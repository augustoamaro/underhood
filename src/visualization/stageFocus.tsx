"use client";
import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

// What joins the cards of the React stage: the component the learner opened
// on the map, whose slots the code then shows, and the one the pointer is
// over, on the map or on the page, which both then outline.
type Pick = { id: string | null; set: (id: string | null) => void };
const none: Pick = { id: null, set: () => {} };
const LensContext = createContext<Pick>(none);
const HoverContext = createContext<Pick>(none);

export function StageFocus({ children }: { children: ReactNode }) {
  const [lens, setLens] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const lensValue = useMemo(() => ({ id: lens, set: setLens }), [lens]);
  const hoverValue = useMemo(() => ({ id: hover, set: setHover }), [hover]);
  return (
    <LensContext.Provider value={lensValue}>
      <HoverContext.Provider value={hoverValue}>
        {children}
      </HoverContext.Provider>
    </LensContext.Provider>
  );
}
/** The component open on the map, if any. */
export const useStageLens = () => useContext(LensContext).id;
export const useSetStageLens = () => useContext(LensContext).set;
/** The component under the pointer, on the map or on the page. */
export const useStageHover = () => useContext(HoverContext);
