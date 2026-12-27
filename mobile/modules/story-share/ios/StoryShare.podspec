Pod::Spec.new do |s|
  s.name           = 'StoryShare'
  s.version        = '1.0.0'
  s.summary        = 'Opens the Instagram story editor with a picture'
  s.description    = s.summary
  s.license        = 'MIT'
  s.author         = 'SoundHub'
  s.homepage       = 'https://soundhubapp.com'
  s.platforms      = { :ios => '15.1' }
  s.swift_version  = '5.4'
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES', 'SWIFT_COMPILATION_MODE' => 'wholemodule' }
  s.source_files   = '**/*.{h,m,swift}'
end
