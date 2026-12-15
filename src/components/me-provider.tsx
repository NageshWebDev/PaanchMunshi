"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { Me, PlanTier } from "@/lib/me-view";

const MeContext = createContext<Me | null>(null);
const SetCreditsContext = createContext<(credits: Me["credits"], tier?: PlanTier) => void>(() => {});

export function MeProvider({ me, children }: { me: Me; children: React.ReactNode }) {
  const [value, setValue] = useState(me);
  useEffect(() => {
    setValue(me);
  }, [me]);
  const setCredits = useCallback((credits: Me["credits"], tier?: PlanTier) => {
    setValue((current) => ({
      ...current,
      credits,
      plan: tier ? { tier } : current.plan,
    }));
  }, []);
  return (
    <SetCreditsContext.Provider value={setCredits}>
      <MeContext.Provider value={value}>{children}</MeContext.Provider>
    </SetCreditsContext.Provider>
  );
}

export function useMe() {
  const me = useContext(MeContext);
  if (!me) throw new Error("useMe must be used inside MeProvider");
  return me;
}

export function useSetCredits() {
  return useContext(SetCreditsContext);
}
