import ExpoModulesCore

/// Looks (3D `.cube` LUTs) and the PHYSIQUE effect for photos, rendered on-device with
/// Core Image. See `LookEngine` for the pipeline.
public class PhotoLookModule: Module {
  public func definition() -> ModuleDefinition {
    Name("PhotoLook")

    AsyncFunction("renderPreviewAsync") { (uri: String, options: [String: Any]) throws -> [String: Any] in
      try Self.run {
        try LookEngine.shared.renderPreview(
          uri: uri,
          lut: options["lut"] as? String,
          physique: Self.physique(options["physique"]),
          maxDimension: (options["maxDimension"] as? NSNumber)?.intValue ?? 1600)
      }
    }

    AsyncFunction("renderAsync") { (uri: String, options: [String: Any]) throws -> [String: Any] in
      try Self.run {
        try LookEngine.shared.render(
          uri: uri,
          lut: options["lut"] as? String,
          intensity: (options["intensity"] as? NSNumber)?.doubleValue ?? 1,
          physique: Self.physique(options["physique"]),
          quality: (options["quality"] as? NSNumber)?.doubleValue ?? 0.95)
      }
    }

    AsyncFunction("inspectLutAsync") { (uri: String) throws -> [String: Any] in
      try Self.run { try LookEngine.shared.inspectLUT(uri: uri) }
    }

    AsyncFunction("exportLutAsync") { (lut: String) throws -> String in
      try Self.run { try LookEngine.shared.exportLUT(lut: lut) }
    }

    AsyncFunction("lutImageAsync") { (lut: String) throws -> [String: Any] in
      try Self.run { try LookEngine.shared.lutImage(lut: lut) }
    }
  }

  private static func physique(_ value: Any?) -> PhysiqueLevel {
    return (value as? String).flatMap(PhysiqueLevel.init(rawValue:)) ?? .off
  }

  /// Turns engine errors into JS errors with a readable message.
  private static func run<T>(_ body: () throws -> T) throws -> T {
    do {
      return try body()
    } catch let error as LookError {
      throw Exception(name: "ERR_PHOTO_LOOK", description: error.description)
    } catch let error as Exception {
      throw error
    } catch {
      throw Exception(name: "ERR_PHOTO_LOOK", description: error.localizedDescription)
    }
  }
}
