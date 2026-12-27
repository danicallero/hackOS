import { type RefObject, useEffect, useRef } from "react";

/** False once the view is gone, for what a late answer must not do then, such as navigating. */
export function useMounted(): RefObject<boolean> {
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return mounted;
}
