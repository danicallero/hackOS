#import <UIKit/UIKit.h>
#import <objc/runtime.h>

// H55, #1898: UIKit's search field (`_UISearchBarTextFieldTokenCounter`) observes its text storage on
// the main queue and never removes the observer. NSNotificationCenter filters by address, so a storage
// React Native later creates at that address on the JS thread matches it, and posting waits for the
// main thread while holding the text-measure lock. If the main thread is measuring text too, as when
// unfolding rebuilds the panes, neither runs again.
//
// React Native's core is prebuilt on iOS, so a pnpm patch of its lock never reaches the app. Delete
// this module once the app ships a React Native with https://github.com/react/react-native/pull/59614.

@interface HackOSTextStorageObserverRemover : NSObject
- (instancetype)initWithCenter:(NSNotificationCenter *)center token:(id<NSObject>)token;
@end

@implementation HackOSTextStorageObserverRemover {
  NSNotificationCenter *_center;
  // The center owns the token; a strong reference would keep the observer's block alive after an early removal.
  __weak id<NSObject> _token;
}

- (instancetype)initWithCenter:(NSNotificationCenter *)center token:(id<NSObject>)token
{
  if (self = [super init]) {
    _center = center;
    _token = token;
  }
  return self;
}

- (void)dealloc
{
  id<NSObject> token = _token;
  if (token != nil) {
    [_center removeObserver:token];
  }
}

@end

typedef id<NSObject> (*AddObserver)(
    NSNotificationCenter *,
    SEL,
    NSNotificationName,
    id,
    NSOperationQueue *,
    void (^)(NSNotification *));

static AddObserver originalAddObserver;

static id<NSObject> addObserver(
    NSNotificationCenter *self,
    SEL _cmd,
    NSNotificationName name,
    id object,
    NSOperationQueue *queue,
    void (^block)(NSNotification *))
{
  id<NSObject> token = originalAddObserver(self, _cmd, name, object, queue, block);
  if (token != nil && [object isKindOfClass:NSTextStorage.class]) {
    HackOSTextStorageObserverRemover *remover =
        [[HackOSTextStorageObserverRemover alloc] initWithCenter:self token:token];
    // Associations are released while the storage is destroyed, before its address can be reused. The
    // remover is its own key, so each observer of one storage keeps its own.
    objc_setAssociatedObject(object, (__bridge const void *)remover, remover, OBJC_ASSOCIATION_RETAIN);
  }
  return token;
}

@interface HackOSTextStorageObservers : NSObject
@end

@implementation HackOSTextStorageObservers

+ (void)load
{
  Method method = class_getInstanceMethod(
      NSNotificationCenter.class, @selector(addObserverForName:object:queue:usingBlock:));
  originalAddObserver = (AddObserver)method_getImplementation(method);
  method_setImplementation(method, (IMP)addObserver);
}

@end
