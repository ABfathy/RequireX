"use client";

import { usePersistentState } from "@/lib/hooks/use-persistent-state";

/** Whether thinking is turned on in this browser. */
export function useThinking(): [boolean, (on: boolean) => void] {
  const [value, setValue] = usePersistentState("rx-thinking", 0);
  return [value === 1, (on) => setValue(on ? 1 : 0)];
}
