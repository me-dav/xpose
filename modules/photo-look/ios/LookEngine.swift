import CoreImage
import CoreImage.CIFilterBuiltins
import Foundation
import ImageIO
import UIKit
import Vision

/// Strength of the PHYSIQUE effect (local contrast + detail on the body).
enum PhysiqueLevel: String {
  case off
  case soft
  case hard
}

/// Renders looks (3D LUTs) and the PHYSIQUE effect on photos with Core Image.
///
/// Order: PHYSIQUE first (on the original pixels, limited to the person via Vision person
/// segmentation), then the LUT, then the LUT is mixed back by `intensity`.
final class LookEngine {
  static let shared = LookEngine()

  /// Name of the resource bundle the podspec puts the built-in `.cube` files in.
  private static let resourceBundleName = "PhotoLookLUTs"
  private static let builtinPrefix = "builtin:"

  private let lock = NSLock()
  private let context = CIContext(options: [.cacheIntermediates: false])
  private let sRGB = CGColorSpace(name: CGColorSpace.sRGB)!

  private var sourceCache: (key: String, image: CIImage)?
  private var maskCache: (uri: String, mask: CIImage?)?
  private var lutCache: [String: CubeLUT] = [:]
  private var previewFiles: [URL] = []

  // MARK: - Public API

  /// Small renders for the editor: `base` is the photo with PHYSIQUE only, `graded` adds the
  /// look at full strength. The editor shows `graded` over `base` with opacity = intensity,
  /// which is exactly the linear mix the full render uses.
  func renderPreview(uri: String, lut: String?, physique: PhysiqueLevel, maxDimension: Int) throws -> [String: Any] {
    lock.lock()
    defer { lock.unlock() }

    let source = try loadSource(uri: uri, maxDimension: max(256, maxDimension), cache: true)
    let (base, personFound) = try applyPhysique(source, uri: uri, level: physique)

    var result: [String: Any] = [
      "width": Int(source.extent.width),
      "height": Int(source.extent.height),
    ]
    if physique != .off {
      result["personFound"] = personFound
    }

    let baseURL = try writePreview(base)
    result["baseUri"] = baseURL.absoluteString
    if let lut = lut {
      let cube = try loadLUT(lut)
      let graded = applyLUT(cube, to: base)
      result["gradedUri"] = try writePreview(graded).absoluteString
    }
    return result
  }

  /// Full-resolution render, written as a JPEG in the caches directory.
  func render(uri: String, lut: String?, intensity: Double, physique: PhysiqueLevel, quality: Double) throws -> [String: Any] {
    lock.lock()
    defer { lock.unlock() }

    let source = try loadSource(uri: uri, maxDimension: 0, cache: false)
    let physiqued = try applyPhysique(source, uri: uri, level: physique)
    var output = physiqued.0
    let personFound = physiqued.1
    if let lut = lut, intensity > 0.001 {
      let cube = try loadLUT(lut)
      let graded = applyLUT(cube, to: output)
      output = mix(output, graded, amount: intensity)
    }

    let directory = try workDirectory("out", clear: true)
    let url = directory.appendingPathComponent("xpose-\(UUID().uuidString).jpg")
    try writeJPEG(output, to: url, quality: quality)
    var result: [String: Any] = [
      "uri": url.absoluteString,
      "width": Int(output.extent.width),
      "height": Int(output.extent.height),
    ]
    if physique != .off {
      result["personFound"] = personFound
    }
    return result
  }

  /// Validates a `.cube` file and returns its size and title.
  func inspectLUT(uri: String) throws -> [String: Any] {
    guard let url = Self.fileURL(from: uri) else {
      throw LookError.message("Unsupported file location")
    }
    let cube = try CubeLUT.parse(url: url)
    var result: [String: Any] = ["size": cube.size]
    if let title = cube.title {
      result["title"] = title
    }
    return result
  }

  /// A `.cube` file that can be shared (e.g. to Files, then imported into Blackmagic Camera).
  func exportLUT(lut: String) throws -> String {
    let url = try lutURL(lut)
    guard lut.hasPrefix(Self.builtinPrefix) else {
      return url.absoluteString
    }
    let directory = try workDirectory("export", clear: false)
    let destination = directory.appendingPathComponent(url.lastPathComponent)
    let fileManager = FileManager.default
    if fileManager.fileExists(atPath: destination.path) {
      try fileManager.removeItem(at: destination)
    }
    try fileManager.copyItem(at: url, to: destination)
    return destination.absoluteString
  }

  /// The LUT as a PNG strip for the live (Skia) camera preview.
  func lutImage(lut: String) throws -> [String: Any] {
    lock.lock()
    defer { lock.unlock() }

    let cube = try loadLUT(lut)
    let directory = try workDirectory("strip", clear: false)
    let url = directory.appendingPathComponent("\(Self.safeName(lut)).png")
    try cube.stripPNG().write(to: url, options: .atomic)
    return ["uri": url.absoluteString, "size": cube.size]
  }

  // MARK: - Source & mask

  private func loadSource(uri: String, maxDimension: Int, cache: Bool) throws -> CIImage {
    let key = "\(uri)#\(maxDimension)"
    if cache, let cached = sourceCache, cached.key == key {
      return cached.image
    }
    guard let url = Self.fileURL(from: uri) else {
      throw LookError.message("Unsupported photo location")
    }
    guard var image = CIImage(contentsOf: url, options: [.applyOrientationProperty: true]) else {
      throw LookError.message("Could not read the photo")
    }
    image = image.transformed(
      by: CGAffineTransform(translationX: -image.extent.origin.x, y: -image.extent.origin.y))

    let longSide = max(image.extent.width, image.extent.height)
    if maxDimension > 0, longSide > CGFloat(maxDimension) {
      let scale = CGFloat(maxDimension) / longSide
      let target = CGRect(
        x: 0, y: 0,
        width: floor(image.extent.width * scale),
        height: floor(image.extent.height * scale))
      let filter = CIFilter.lanczosScaleTransform()
      filter.inputImage = image.clampedToExtent()
      filter.scale = Float(scale)
      filter.aspectRatio = 1
      image = (filter.outputImage ?? image).cropped(to: target)
    }

    if cache {
      // Decode once; slider and look changes then only re-run the cheap filters.
      guard let cgImage = context.createCGImage(image, from: image.extent, format: .RGBA8, colorSpace: sRGB) else {
        throw LookError.message("Could not decode the photo")
      }
      image = CIImage(cgImage: cgImage)
      sourceCache = (key, image)
    }
    return image
  }

  /// Person mask (1 = person) at the mask's own resolution, or nil when nobody was found.
  /// Computed once per photo on a small copy; scaled to whatever size is being rendered.
  private func personMask(uri: String) throws -> CIImage? {
    if let cached = maskCache, cached.uri == uri {
      return cached.mask
    }
    let small = try loadSource(uri: uri, maxDimension: 1024, cache: false)
    var mask: CIImage?

    let request = VNGeneratePersonSegmentationRequest()
    request.qualityLevel = .accurate
    request.outputPixelFormat = kCVPixelFormatType_OneComponent8
    let handler = VNImageRequestHandler(ciImage: small, options: [:])
    do {
      try handler.perform([request])
      if let buffer = request.results?.first?.pixelBuffer {
        let candidate = CIImage(cvPixelBuffer: buffer)
        if coverage(of: candidate) >= 0.01 {
          mask = candidate
        }
      }
    } catch {
      NSLog("[PhotoLook] person segmentation failed: \(error)")
    }
    maskCache = (uri, mask)
    return mask
  }

  private func coverage(of mask: CIImage) -> Double {
    let average = CIFilter.areaAverage()
    average.inputImage = mask
    average.extent = mask.extent
    guard let output = average.outputImage else { return 0 }
    var pixel = [UInt8](repeating: 0, count: 4)
    context.render(
      output, toBitmap: &pixel, rowBytes: 4,
      bounds: CGRect(x: 0, y: 0, width: 1, height: 1),
      format: .RGBA8, colorSpace: nil)
    return Double(pixel[0]) / 255
  }

  // MARK: - PHYSIQUE

  /// Gym "HDR" look: local contrast at three scales (shape, muscle separation, veins/texture),
  /// a little shadow lift and highlight roll-off. Applied to the person only when one is found.
  private func applyPhysique(_ image: CIImage, uri: String, level: PhysiqueLevel) throws -> (CIImage, Bool) {
    guard level != .off else { return (image, false) }
    let hard = level == .hard
    let extent = image.extent
    let longSide = Float(max(extent.width, extent.height))

    // Sharpen in gamma-encoded space so highlights don't get harsh halos.
    var detail = image.applyingFilter("CILinearToSRGBToneCurve")
    detail = unsharp(detail, radius: longSide / 110, intensity: hard ? 0.7 : 0.38, extent: extent)
    detail = unsharp(detail, radius: longSide / 420, intensity: hard ? 0.9 : 0.5, extent: extent)
    detail = unsharp(detail, radius: max(1, longSide / 1800), intensity: hard ? 0.6 : 0.35, extent: extent)
    detail = detail.applyingFilter("CISRGBToneCurveToLinear")

    let tone = CIFilter.highlightShadowAdjust()
    tone.inputImage = detail
    tone.shadowAmount = hard ? 0.3 : 0.15
    tone.highlightAmount = hard ? 0.85 : 0.95
    detail = (tone.outputImage ?? detail).cropped(to: extent)

    if hard {
      let controls = CIFilter.colorControls()
      controls.inputImage = detail
      controls.saturation = 0.9
      controls.contrast = 1.05
      controls.brightness = 0
      detail = (controls.outputImage ?? detail).cropped(to: extent)
    }

    guard let rawMask = try personMask(uri: uri) else {
      return (detail, false) // nobody found: whole photo
    }
    let scaled = rawMask.transformed(
      by: CGAffineTransform(
        scaleX: extent.width / rawMask.extent.width,
        y: extent.height / rawMask.extent.height))
    let blur = CIFilter.gaussianBlur()
    blur.inputImage = scaled.clampedToExtent()
    blur.radius = max(1, longSide / 500)
    let mask = (blur.outputImage ?? scaled).cropped(to: extent)

    let blend = CIFilter.blendWithMask()
    blend.inputImage = detail
    blend.backgroundImage = image
    blend.maskImage = mask
    return ((blend.outputImage ?? detail).cropped(to: extent), true)
  }

  private func unsharp(_ image: CIImage, radius: Float, intensity: Float, extent: CGRect) -> CIImage {
    let filter = CIFilter.unsharpMask()
    filter.inputImage = image.clampedToExtent()
    filter.radius = radius
    filter.intensity = intensity
    return (filter.outputImage ?? image).cropped(to: extent)
  }

  // MARK: - LUT

  private func applyLUT(_ cube: CubeLUT, to image: CIImage) -> CIImage {
    // Values are looked up in gamma-encoded sRGB, the space .cube looks are authored in.
    let filter = CIFilter(
      name: "CIColorCubeWithColorSpace",
      parameters: [
        kCIInputImageKey: image,
        "inputCubeDimension": cube.size,
        "inputCubeData": cube.cubeData,
        "inputColorSpace": sRGB,
      ])
    return (filter?.outputImage ?? image).cropped(to: image.extent)
  }

  private func mix(_ base: CIImage, _ graded: CIImage, amount: Double) -> CIImage {
    if amount >= 0.999 { return graded }
    let dissolve = CIFilter.dissolveTransition()
    dissolve.inputImage = base
    dissolve.targetImage = graded
    dissolve.time = Float(min(1, max(0, amount)))
    return (dissolve.outputImage ?? graded).cropped(to: base.extent)
  }

  private func loadLUT(_ lut: String) throws -> CubeLUT {
    if let cached = lutCache[lut] {
      return cached
    }
    let url = try lutURL(lut)
    let cube = try CubeLUT.parse(url: url)
    if lutCache.count > 8 {
      lutCache.removeAll()
    }
    lutCache[lut] = cube
    return cube
  }

  private func lutURL(_ lut: String) throws -> URL {
    if lut.hasPrefix(Self.builtinPrefix) {
      let name = String(lut.dropFirst(Self.builtinPrefix.count))
      guard let url = Self.builtinLUTURL(name: name) else {
        throw LookError.message("Built-in look \(name) is missing from the app")
      }
      return url
    }
    guard let url = Self.fileURL(from: lut), FileManager.default.fileExists(atPath: url.path) else {
      throw LookError.message("The LUT file is missing")
    }
    return url
  }

  private static func builtinLUTURL(name: String) -> URL? {
    let bundles = [Bundle.main, Bundle(for: LookEngine.self)]
    for bundle in bundles {
      if let bundleURL = bundle.url(forResource: resourceBundleName, withExtension: "bundle"),
        let resources = Bundle(url: bundleURL),
        let url = resources.url(forResource: name, withExtension: "cube")
      {
        return url
      }
      if let url = bundle.url(forResource: name, withExtension: "cube") {
        return url
      }
    }
    return nil
  }

  // MARK: - Output

  private func writePreview(_ image: CIImage) throws -> URL {
    let directory = try workDirectory("preview", clear: false)
    let url = directory.appendingPathComponent("p-\(UUID().uuidString).jpg")
    try writeJPEG(image, to: url, quality: 0.9)
    // Keep a few recent files so the editor can still show the previous frame while the next
    // one loads; delete the rest.
    previewFiles.append(url)
    while previewFiles.count > 8 {
      try? FileManager.default.removeItem(at: previewFiles.removeFirst())
    }
    return url
  }

  private func writeJPEG(_ image: CIImage, to url: URL, quality: Double) throws {
    let options: [CIImageRepresentationOption: Any] = [
      CIImageRepresentationOption(rawValue: kCGImageDestinationLossyCompressionQuality as String): quality
    ]
    guard let data = context.jpegRepresentation(of: image, colorSpace: sRGB, options: options) else {
      throw LookError.message("Could not encode the photo")
    }
    try data.write(to: url, options: .atomic)
  }

  private func workDirectory(_ name: String, clear: Bool) throws -> URL {
    let fileManager = FileManager.default
    let caches = try fileManager.url(
      for: .cachesDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
    let directory = caches.appendingPathComponent("PhotoLook", isDirectory: true)
      .appendingPathComponent(name, isDirectory: true)
    if clear, fileManager.fileExists(atPath: directory.path) {
      try? fileManager.removeItem(at: directory)
    }
    try fileManager.createDirectory(at: directory, withIntermediateDirectories: true)
    return directory
  }

  // MARK: - Helpers

  static func fileURL(from uri: String) -> URL? {
    if uri.hasPrefix("file://") {
      return URL(string: uri)
    }
    if uri.hasPrefix("/") {
      return URL(fileURLWithPath: uri)
    }
    return nil
  }

  private static func safeName(_ value: String) -> String {
    let allowed = CharacterSet.alphanumerics
    let mapped = value.unicodeScalars.map { allowed.contains($0) ? Character($0) : "_" }
    return String(String(mapped).suffix(80))
  }
}
