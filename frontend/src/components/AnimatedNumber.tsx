import { useEffect, useState } from "react";
import { animate, useMotionValue } from "motion/react";

interface AnimatedNumberProps {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  className?: string;
}

export function AnimatedNumber({
  value,
  decimals = 0,
  prefix = "",
  suffix = "",
  className = "",
}: AnimatedNumberProps) {
  const motionVal = useMotionValue(value);
  const [display, setDisplay] = useState<string>(() => value.toFixed(decimals));

  useEffect(() => {
    const controls = animate(motionVal, value, {
      type: "spring",
      stiffness: 180,
      damping: 26,
      mass: 0.8,
      onUpdate: (latest) => {
        setDisplay(latest.toFixed(decimals));
      },
    });
    return () => controls.stop();
  }, [value, decimals, motionVal]);

  return (
    <span className={`tabular-nums ${className}`}>
      {prefix}
      {display}
      {suffix}
    </span>
  );
}
