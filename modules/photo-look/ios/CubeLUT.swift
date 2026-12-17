import CoreGraphics
import Foundation
import UIKit

/// A parsed 3D `.cube` LUT (Adobe/Resolve format), as used by Blackmagic Camera, Resolve,
/// Premiere and Final Cut. Values are stored as RGBA Float32 with red changing fastest, which is
/// both the `.cube` order and the layout `CIColorCube` expects.
final class CubeLUT {
  let size: Int
  let title: String?
  /// size³ × RGBA Float32.
  let rgba: [Float]

  init(size: Int, title: String?, rgba: [Float]) {
    self.size = size
    self.title = title
    self.rgba = rgba
  }

  var cubeData: Data {
    return rgba.withUnsafeBufferPointer { Data(buffer: $0) }
  }

  static func parse(url: URL) throws -> CubeLUT {
    let raw: String
    do {
      raw = try String(contentsOf: url, encoding: .utf8)
    } catch {
      guard let latin = try? String(contentsOf: url, encoding: .isoLatin1) else {
        throw LookError.message("Could not read the LUT file")
      }
      raw = latin
    }

    var size = 0
    var title: String?
    var values: [Float] = []

    for rawLine in raw.split(whereSeparator: { $0 == "\n" || $0 == "\r" }) {
      let line = rawLine.trimmingCharacters(in: .whitespaces)
      if line.isEmpty || line.hasPrefix("#") {
        continue
      }
      let first = line.first!
      if first.isLetter {
        let parts = line.split(whereSeparator: { $0 == " " || $0 == "\t" })
        let keyword = parts.first.map { String($0).uppercased() } ?? ""
        switch keyword {
        case "TITLE":
          title = line.dropFirst(5)
            .trimmingCharacters(in: .whitespaces)
            .trimmingCharacters(in: CharacterSet(charactersIn: "\""))
        case "LUT_3D_SIZE":
          guard parts.count >= 2, let n = Int(parts[1]) else {
            throw LookError.message("Invalid LUT_3D_SIZE")
          }
          size = n
          values.reserveCapacity(n * n * n * 4)
        case "LUT_1D_SIZE":
          throw LookError.message("1D LUTs are not supported. Use a 3D .cube LUT.")
        case "DOMAIN_MIN":
          if !floats(parts.dropFirst()).allSatisfy({ abs($0) < 0.0001 }) {
            throw LookError.message("LUTs with a custom DOMAIN_MIN are not supported")
          }
        case "DOMAIN_MAX":
          if !floats(parts.dropFirst()).allSatisfy({ abs($0 - 1) < 0.0001 }) {
            throw LookError.message("LUTs with a custom DOMAIN_MAX are not supported")
          }
        case "LUT_3D_INPUT_RANGE":
          let range = floats(parts.dropFirst())
          if range.count != 2 || abs(range[0]) > 0.0001 || abs(range[1] - 1) > 0.0001 {
            throw LookError.message("LUTs with a custom input range are not supported")
          }
        default:
          continue // unknown keyword: ignore, like most readers do
        }
        continue
      }

      let parts = line.split(whereSeparator: { $0 == " " || $0 == "\t" })
      guard parts.count >= 3,
        let r = Float(parts[0]), let g = Float(parts[1]), let b = Float(parts[2])
      else {
        throw LookError.message("Invalid LUT data line: \(line.prefix(40))")
      }
      values.append(r)
      values.append(g)
      values.append(b)
      values.append(1)
    }

    guard size >= 2 else {
      throw LookError.message("Not a 3D .cube LUT (LUT_3D_SIZE missing)")
    }
    guard size <= 64 else {
      throw LookError.message("LUT is too large (\(size)³). The maximum is 64³.")
    }
    guard values.count == size * size * size * 4 else {
      throw LookError.message("LUT has \(values.count / 4) entries, expected \(size * size * size)")
    }
    return CubeLUT(size: size, title: title, rgba: values)
  }

  private static func floats<S: Sequence>(_ parts: S) -> [Float] where S.Element == Substring {
    return parts.compactMap { Float($0) }
  }

  /// The LUT laid out as a 2D strip (size² × size): blue picks the tile along x, red is x
  /// within a tile, green is y. Used by the live camera preview shader.
  func stripPNG() throws -> Data {
    let n = size
    let width = n * n
    let height = n
    var bytes = [UInt8](repeating: 255, count: width * height * 4)
    for b in 0..<n {
      for g in 0..<n {
        for r in 0..<n {
          let src = ((b * n + g) * n + r) * 4
          let dst = (g * width + b * n + r) * 4
          for c in 0..<3 {
            let v = min(1, max(0, rgba[src + c]))
            bytes[dst + c] = UInt8((v * 255).rounded())
          }
        }
      }
    }
    guard
      let provider = CGDataProvider(data: Data(bytes) as CFData),
      let colorSpace = CGColorSpace(name: CGColorSpace.sRGB),
      let cgImage = CGImage(
        width: width,
        height: height,
        bitsPerComponent: 8,
        bitsPerPixel: 32,
        bytesPerRow: width * 4,
        space: colorSpace,
        bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.noneSkipLast.rawValue),
        provider: provider,
        decode: nil,
        shouldInterpolate: false,
        intent: .defaultIntent
      ),
      let png = UIImage(cgImage: cgImage).pngData()
    else {
      throw LookError.message("Could not encode the LUT preview image")
    }
    return png
  }
}

enum LookError: Error, CustomStringConvertible {
  case message(String)

  var description: String {
    switch self {
    case .message(let text):
      return text
    }
  }
}
