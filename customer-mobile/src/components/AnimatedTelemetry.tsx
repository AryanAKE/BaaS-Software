/**
 * Subtle, production-grade telemetry animations:
 * - useSmoothNumber: eases numeric readouts smoothly on live updates
 * - AnimatedGaugeBar: smoothly animates progress bar fill width
 */
import React, { useEffect, useRef, useState } from 'react';
import { Animated, StyleProp, View, ViewStyle } from 'react-native';

export function useSmoothNumber(
  target: number | null | undefined,
  duration = 420
): number | null {
  const [displayValue, setDisplayValue] = useState<number | null>(
    target ?? null
  );
  const currentRef = useRef<number | null>(target ?? null);

  useEffect(() => {
    if (target === null || target === undefined || Number.isNaN(target)) {
      currentRef.current = null;
      setDisplayValue(null);
      return;
    }

    const startVal = currentRef.current ?? target;
    if (Math.abs(startVal - target) < 0.01) {
      currentRef.current = target;
      setDisplayValue(target);
      return;
    }

    let rafId: number | null = null;
    const startTime = Date.now();

    const step = () => {
      const elapsed = Date.now() - startTime;
      const progress = Math.min(1, elapsed / duration);
      // Cubic ease-out
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = startVal + (target - startVal) * eased;
      currentRef.current = next;
      setDisplayValue(next);
      if (progress < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        currentRef.current = target;
        setDisplayValue(target);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [target, duration]);

  return displayValue;
}

interface AnimatedGaugeBarProps {
  percent: number;
  fillColor: string;
  trackStyle?: StyleProp<ViewStyle>;
  fillStyle?: StyleProp<ViewStyle>;
  minPercent?: number;
}

export const AnimatedGaugeBar: React.FC<AnimatedGaugeBarProps> = ({
  percent,
  fillColor,
  trackStyle,
  fillStyle,
  minPercent = 4,
}) => {
  const clamped = Math.max(minPercent, Math.min(100, percent));
  const widthAnim = useRef(new Animated.Value(clamped)).current;

  useEffect(() => {
    Animated.timing(widthAnim, {
      toValue: clamped,
      duration: 450,
      useNativeDriver: false,
    }).start();
  }, [clamped, widthAnim]);

  const animatedWidth = widthAnim.interpolate({
    inputRange: [0, 100],
    outputRange: ['0%', '100%'],
  });

  return (
    <View style={trackStyle}>
      <Animated.View
        style={[
          fillStyle,
          {
            width: animatedWidth,
            backgroundColor: fillColor,
          },
        ]}
      />
    </View>
  );
};
