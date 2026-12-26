// #1898: leaves observers on freed text storages, as UIKit's search field does, then creates storages
// on a background thread while the main thread is busy, as React Native does when it measures text.
#import <UIKit/UIKit.h>

static const int kFreedStorages = 40;
static const int kNewStorages = 20000;

static void observe(NSTextStorage *storage, void (^block)(NSNotification *))
{
  [NSNotificationCenter.defaultCenter addObserverForName:NSTextStorageDidProcessEditingNotification
                                                  object:storage
                                                   queue:NSOperationQueue.mainQueue
                                              usingBlock:block];
}

int main(void)
{
  __block int liveCalls = 0;
  NSTextStorage *live = [[NSTextStorage alloc] initWithString:@"a"];
  observe(live, ^(__unused NSNotification *note) { liveCalls++; });
  observe(live, ^(__unused NSNotification *note) { liveCalls++; });

  NSMutableSet<NSValue *> *freed = [NSMutableSet new];
  @autoreleasepool {
    NSMutableArray<NSTextStorage *> *storages = [NSMutableArray new];
    for (int i = 0; i < kFreedStorages; i++) {
      NSTextStorage *storage = [[NSTextStorage alloc] initWithString:@"search"];
      observe(storage, ^(__unused NSNotification *note) {});
      [storages addObject:storage];
      [freed addObject:[NSValue valueWithNonretainedObject:storage]];
    }
  }

  __block int reused = 0;
  dispatch_semaphore_t finished = dispatch_semaphore_create(0);
  dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
    NSMutableArray<NSTextStorage *> *kept = [NSMutableArray new];
    for (int i = 0; i < kNewStorages; i++) {
      NSTextStorage *storage = [[NSTextStorage alloc] initWithString:@"measured"];
      if ([freed containsObject:[NSValue valueWithNonretainedObject:storage]]) reused++;
      [kept addObject:storage];
    }
    dispatch_semaphore_signal(finished);
  });
  BOOL blocked = dispatch_semaphore_wait(finished, dispatch_time(DISPATCH_TIME_NOW, 5 * NSEC_PER_SEC)) != 0;

  [live replaceCharactersInRange:NSMakeRange(0, 1) withString:@"b"];
  printf("{\"blocked\":%s,\"reused\":%d,\"liveCalls\":%d}\n", blocked ? "true" : "false", reused, liveCalls);
  return 0;
}
