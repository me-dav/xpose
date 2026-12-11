import CoreImage
import CoreImage.CIFilterBuiltins
import ExpoModulesCore
import UIKit
import Vision

/// Lifts the foreground subject (person, pet, object) out of a reference photo on-device with
/// Vision, and writes two transparent PNGs the same size as the (downscaled) photo:
/// - a cutout: the subject's pixels with the background removed
/// - an outline: a light contour line with a soft dark halo around the subject
/// Both keep the photo's full canvas, so they line up exactly with the original when drawn with
/// the same `contain` fit.
public class SubjectCutoutModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SubjectCutout")

    Function("isSupported") { () -> Bool in
      if #available(iOS 17.0, *) {
        return true
      }
      return false
    }

    // Resolves to null when Vision finds no subject in the photo.
    AsyncFunction("cutoutAsync") { (uri: String, maxDimension: Int) throws -> [String: Any]? in
      guard #available(iOS 17.0, *) else {
        return nil
      }
      return try SubjectCutoutProcessor.process(uri: uri, maxDimension: maxDimension)
    }
  }
}

@available(iOS 17.0, *)
enum SubjectCutoutProcessor {
  private static let ciContext = CIContext(options: [.cacheIntermediates: false])

  static func process(uri: String, maxDimension: Int) throws -> [String: Any]? {
    guard let url = fileURL(from: uri), let source = UIImage(contentsOfFile: url.path) else {
      throw cutoutError("Could not read the reference photo")
    }
    let image = normalized(source, maxDimension: CGFloat(max(256, maxDimension)))
    guard let cgImage = image.cgImage else {
      throw cutoutError("Could not decode the reference photo")
    }

    let request = VNGenerateForegroundInstanceMaskRequest()
    let handler = VNImageRequestHandler(cgImage: cgImage, orientation: .up, options: [:])
    try handler.perform([request])
    guard let observation = request.results?.first, !observation.allInstances.isEmpty else {
      return nil
    }

    // Soft-edged mask at the full resolution of `cgImage` (1 = subject, 0 = background).
    let maskBuffer = try observation.generateScaledMaskForImage(
      forInstances: observation.allInstances,
      from: handler
    )
    let original = CIImage(cgImage: cgImage)
    let extent = original.extent
    let mask = CIImage(cvPixelBuffer: maskBuffer)
    let clear = CIImage(color: .clear).cropped(to: extent)

    let cutout = blend(original, over: clear, mask: mask, extent: extent)
    let outline = makeOutline(mask: mask, extent: extent)

    let directory = try outputDirectory()
    let id = UUID().uuidString
    let cutoutURL = directory.appendingPathComponent("cutout-\(id).png")
    let outlineURL = directory.appendingPathComponent("outline-\(id).png")
    try writePNG(cutout, to: cutoutURL, extent: extent)
    try writePNG(outline, to: outlineURL, extent: extent)

    return [
      "cutoutUri": cutoutURL.absoluteString,
      "outlineUri": outlineURL.absoluteString,
      "width": Int(extent.width),
      "height": Int(extent.height),
    ]
  }

  // MARK: - Outline

  /// A crisp light line on the subject's edge over a wider, translucent dark halo, so the
  /// contour reads on both bright and dark scenes.
  private static func makeOutline(mask: CIImage, extent: CGRect) -> CIImage {
    let longSide = max(extent.width, extent.height)
    let lineRadius = Float(max(1.5, longSide / 620))
    let haloRadius = lineRadius * 2.4

    let lineMask = edgeBand(of: mask, radius: lineRadius, extent: extent)
    let haloMask = edgeBand(of: mask, radius: haloRadius, extent: extent)

    let clear = CIImage(color: .clear).cropped(to: extent)
    let dark = CIImage(color: CIColor(red: 0, green: 0, blue: 0, alpha: 0.5)).cropped(to: extent)
    let light = CIImage(color: CIColor(red: 1, green: 1, blue: 1, alpha: 1)).cropped(to: extent)

    let halo = blend(dark, over: clear, mask: haloMask, extent: extent)
    return blend(light, over: halo, mask: lineMask, extent: extent)
  }

  /// Band of width ~2×radius along the mask's edge (dilation minus erosion), brightened so the
  /// soft Vision edge becomes a solid line.
  private static func edgeBand(of mask: CIImage, radius: Float, extent: CGRect) -> CIImage {
    let gradient = CIFilter.morphologyGradient()
    gradient.inputImage = mask.clampedToExtent()
    gradient.radius = radius
    let band = (gradient.outputImage ?? mask).cropped(to: extent)

    let boost = CIFilter.gammaAdjust()
    boost.inputImage = band
    boost.power = 0.45
    return (boost.outputImage ?? band).cropped(to: extent)
  }

  // MARK: - Helpers

  private static func blend(_ image: CIImage, over background: CIImage, mask: CIImage, extent: CGRect) -> CIImage {
    let filter = CIFilter.blendWithMask()
    filter.inputImage = image
    filter.backgroundImage = background
    filter.maskImage = mask
    return (filter.outputImage ?? background).cropped(to: extent)
  }

  /// Applies EXIF orientation and downsizes so the long side is at most `maxDimension` pixels.
  private static func normalized(_ image: UIImage, maxDimension: CGFloat) -> UIImage {
    let size = image.size
    let scale = min(1, maxDimension / max(size.width, size.height))
    let target = CGSize(width: max(1, floor(size.width * scale)), height: max(1, floor(size.height * scale)))
    let format = UIGraphicsImageRendererFormat()
    format.scale = 1
    format.opaque = true
    format.preferredRange = .standard
    let renderer = UIGraphicsImageRenderer(size: target, format: format)
    return renderer.image { _ in
      image.draw(in: CGRect(origin: .zero, size: target))
    }
  }

  private static func writePNG(_ image: CIImage, to url: URL, extent: CGRect) throws {
    guard
      let colorSpace = CGColorSpace(name: CGColorSpace.sRGB),
      let data = ciContext.pngRepresentation(of: image.cropped(to: extent), format: .RGBA8, colorSpace: colorSpace)
    else {
      throw cutoutError("Could not encode the cutout image")
    }
    try data.write(to: url, options: .atomic)
  }

  /// Only one reference is active at a time, so older cutouts are removed on each run.
  private static func outputDirectory() throws -> URL {
    let fileManager = FileManager.default
    let caches = try fileManager.url(for: .cachesDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
    let directory = caches.appendingPathComponent("SubjectCutout", isDirectory: true)
    if fileManager.fileExists(atPath: directory.path) {
      try? fileManager.removeItem(at: directory)
    }
    try fileManager.createDirectory(at: directory, withIntermediateDirectories: true)
    return directory
  }

  private static func fileURL(from uri: String) -> URL? {
    if uri.hasPrefix("file://") {
      return URL(string: uri)
    }
    if uri.hasPrefix("/") {
      return URL(fileURLWithPath: uri)
    }
    return nil
  }

  private static func cutoutError(_ description: String) -> Exception {
    return Exception(name: "ERR_SUBJECT_CUTOUT", description: description)
  }
}
