Pod::Spec.new do |s|
  s.name = 'LargeTitleMargin'
  s.version = '0.1.0'
  s.summary = 'Lines a native large title up with the page under it'
  s.description = 'Gives the navigation bar the leading margin of the column the rows stand in.'
  s.author = 'hackOS'
  s.homepage = 'https://github.com/danicallero/hackOS'
  s.platforms = { :ios => '16.4' }
  s.source = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = '**/*.{swift,h,m,mm}'
end
