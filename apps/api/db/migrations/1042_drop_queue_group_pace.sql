-- DELTA(H38, H39): packages/shared/src/queue-estimate.ts owns every estimate since #2050 and no
-- release that can still be rolled back to reads this function (#2051). It is numbered after 1038,
-- which creates it again.
DROP FUNCTION public.queue_group_pace(integer);
