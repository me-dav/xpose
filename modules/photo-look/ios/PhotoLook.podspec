Pod::Spec.new do |s|
  s.name           = 'PhotoLook'
  s.version        = '1.0.0'
  s.summary        = 'Looks (3D LUTs) and the PHYSIQUE effect for Xpose photos'
  s.description    = 'Applies .cube LUTs and a person-masked local-contrast effect to photos with Core Image and Vision.'
  s.license        = 'MIT'
  s.author         = 'Xpose'
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = {
    :ios => '16.4'
  }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = "**/*.{h,m,swift}"
  # Built-in looks, shipped inside the app as PhotoLookLUTs.bundle.
  s.resource_bundles = {
    'PhotoLookLUTs' => ['luts/*.cube']
  }
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
