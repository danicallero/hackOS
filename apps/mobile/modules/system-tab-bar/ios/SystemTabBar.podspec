Pod::Spec.new do |s|
  s.name = 'SystemTabBar'
  s.version = '0.1.0'
  s.summary = 'A standalone UITabBar for the direct tabs of the custom tab bar'
  s.description = 'Gives the custom tab bar the system Liquid Glass lens beside its own overflow button.'
  s.author = 'hackOS'
  s.homepage = 'https://github.com/danicallero/hackOS'
  s.platforms = { :ios => '16.4' }
  s.source = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = '**/*.{swift,h,m,mm}'
end
