Pod::Spec.new do |s|
  s.name = 'TextStorageObservers'
  s.version = '0.1.0'
  s.summary = 'Removes notification observers of freed text storages'
  s.description = 'Keeps a UIKit search field from leaving an observer that deadlocks React Native text measurement.'
  s.author = 'hackOS'
  s.homepage = 'https://github.com/danicallero/hackOS'
  s.platforms = { :ios => '16.4' }
  s.source = { git: '' }
  s.static_framework = true
  s.source_files = '**/*.{h,m}'
end
