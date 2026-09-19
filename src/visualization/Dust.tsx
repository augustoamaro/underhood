"use client";
import {
  motion,
  useIsPresent,
  useReducedMotion,
  type TargetAndTransition,
} from "framer-motion";

const GRAINS = 44;
/** The same grains every time: render must not roll dice. */
const grain = (i: number, salt: number) => {
  const n = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return n - Math.floor(n);
};
/** How long a value takes to blow away; the wipe and the grains share it. */
export const DUST_SECONDS = 0.95;
/**
 * What is left when a value stops existing: a variable whose scope ended, an
 * object nothing points to any more. Placed inside an element that is leaving
 * an AnimatePresence, it turns that element to dust, left to right, while the
 * element itself is wiped away underneath. While the element lives, it renders
 * nothing.
 */
export function Dust() {
  const present = useIsPresent();
  const reduced = useReducedMotion();
  if (present || reduced) return null;
  return (
    <span className="dust" aria-hidden="true">
      {Array.from({ length: GRAINS }, (_, i) => {
        const x = grain(i, 1);
        const size = 2 + Math.round(grain(i, 4) * 3);
        return (
          <motion.i
            key={i}
            style={{
              left: `${x * 100}%`,
              top: `${grain(i, 2) * 100}%`,
              width: size,
              height: size,
            }}
            initial={{ opacity: 0, x: 0, y: 0 }}
            animate={{
              opacity: [0, 1, 0],
              x: 24 + grain(i, 3) * 70,
              y: -(10 + grain(i, 5) * 40),
              rotate: grain(i, 6) * 180,
            }}
            transition={{
              duration: DUST_SECONDS * 0.75,
              // A grain lifts off as the wipe passes its column.
              delay: x * DUST_SECONDS * 0.55,
              ease: "easeOut",
            }}
          />
        );
      })}
    </span>
  );
}
/** The element under the dust: wiped away left to right as the grains lift. */
export const turnToDust: TargetAndTransition = {
  // The wipe is a variable the content clips itself by, so the grains, which
  // live in the same element, are free to drift out past its edges.
  "--wipe": "100%",
  opacity: [1, 1, 1, 0],
  transition: { duration: DUST_SECONDS, ease: "easeIn" },
} as TargetAndTransition;
