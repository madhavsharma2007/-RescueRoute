import { liquidMetalFragmentShader, ShaderMount } from "@paper-design/shaders";
import { Sparkles } from "lucide-react";
import type React from "react";
import { useEffect, useMemo, useRef, useState } from "react";

interface LiquidMetalButtonProps {
  label?: string;
  onClick?: () => void;
  viewMode?: "text" | "icon";
  disabled?: boolean;
}

export function LiquidMetalButton({
  label = "Get Started",
  onClick,
  viewMode = "text",
  disabled = false,
}: LiquidMetalButtonProps) {
  const [isHovered, setIsHovered] = useState(false);
  const [isPressed, setIsPressed] = useState(false);
  const [ripples, setRipples] = useState<
    Array<{ x: number; y: number; id: number }>
  >([]);
  const shaderRef = useRef<HTMLDivElement>(null);
  const shaderMount = useRef<{
    destroy?: () => void;
    setSpeed?: (speed: number) => void;
  } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const rippleId = useRef(0);
  const shaderUnmountTimer = useRef<number | null>(null);

  const dimensions = useMemo(() => {
    if (viewMode === "icon") {
      return {
        width: 46,
        height: 46,
        innerWidth: 42,
        innerHeight: 42,
        shaderWidth: 46,
        shaderHeight: 46,
      };
    }
    const width = Math.max(142, Math.ceil(label.length * 7.2 + 20));
    return {
      width,
      height: 46,
      innerWidth: width - 4,
      innerHeight: 42,
      shaderWidth: width,
      shaderHeight: 46,
    };
  }, [label, viewMode]);

  useEffect(() => {
    const styleId = "shader-canvas-style-exploded";
    if (!document.getElementById(styleId)) {
      const style = document.createElement("style");
      style.id = styleId;
      style.textContent = `
        .shader-container-exploded canvas {
          width: 100% !important;
          height: 100% !important;
          display: block !important;
          position: absolute !important;
          top: 0 !important;
          left: 0 !important;
          border-radius: 100px !important;
        }
        @keyframes ripple-animation {
          0% {
            transform: translate(-50%, -50%) scale(0);
            opacity: 0.6;
          }
          100% {
            transform: translate(-50%, -50%) scale(4);
            opacity: 0;
          }
        }
      `;
      document.head.appendChild(style);
    }

    return () => {
      if (shaderUnmountTimer.current !== null) {
        window.clearTimeout(shaderUnmountTimer.current);
      }
      shaderMount.current?.destroy?.();
      shaderMount.current = null;
    };
  }, []);

  const mountShader = () => {
    if (!shaderRef.current || shaderMount.current) return;
    try {
      shaderMount.current = new ShaderMount(
        shaderRef.current,
        liquidMetalFragmentShader,
        {
          u_repetition: 4,
          u_softness: 0.5,
          u_shiftRed: 0.3,
          u_shiftBlue: 0.3,
          u_distortion: 0,
          u_contour: 0,
          u_angle: 45,
          u_scale: 8,
          u_shape: 1,
          u_offsetX: 0.1,
          u_offsetY: -0.1,
        },
        undefined,
        0.6,
      );
    } catch (error) {
      console.error("Failed to load the LiquidMetalButton shader.", error);
    }
  };

  const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    shaderMount.current?.setSpeed?.(2.4);
    window.setTimeout(() => {
      shaderMount.current?.setSpeed?.(isHovered ? 1 : 0.6);
    }, 300);

    if (buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      const ripple = {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
        id: rippleId.current++,
      };
      setRipples((previous) => [...previous, ripple]);
      window.setTimeout(() => {
        setRipples((previous) =>
          previous.filter((item) => item.id !== ripple.id),
        );
      }, 600);
    }
    onClick?.();
  };

  return (
    <div className="relative inline-block liquid-button-shell">
      <div style={{ perspective: "1000px", perspectiveOrigin: "50% 50%" }}>
        <div
          style={{
            position: "relative",
            width: `${dimensions.width}px`,
            height: `${dimensions.height}px`,
            transformStyle: "preserve-3d",
            transition:
              "all 0.8s cubic-bezier(0.34, 1.56, 0.64, 1), width 0.4s ease, height 0.4s ease",
          }}
        >
          <div
            style={{
              position: "absolute",
              inset: 0,
              width: `${dimensions.width}px`,
              height: `${dimensions.height}px`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "6px",
              transformStyle: "preserve-3d",
              transform: "translateZ(20px)",
              zIndex: 30,
              pointerEvents: "none",
            }}
          >
            {viewMode === "icon" ? (
              <Sparkles
                size={16}
                style={{
                  color: "#f6faf7",
                  filter: "drop-shadow(0 1px 2px rgba(0, 0, 0, 0.5))",
                }}
              />
            ) : (
              <span className="liquid-button-label">{label}</span>
            )}
          </div>

          <div
            style={{
              position: "absolute",
              inset: 0,
              width: `${dimensions.width}px`,
              height: `${dimensions.height}px`,
              transformStyle: "preserve-3d",
              transform: `translateZ(10px) ${isPressed ? "translateY(1px) scale(0.98)" : "translateY(0) scale(1)"}`,
              zIndex: 20,
            }}
          >
            <div
              style={{
                width: `${dimensions.innerWidth}px`,
                height: `${dimensions.innerHeight}px`,
                margin: "2px",
                borderRadius: "100px",
                background: "linear-gradient(180deg, #202020 0%, #000000 100%)",
                boxShadow: isPressed
                  ? "inset 0 2px 4px rgba(0, 0, 0, 0.4)"
                  : "none",
              }}
            />
          </div>

          <div
            style={{
              position: "absolute",
              inset: 0,
              width: `${dimensions.width}px`,
              height: `${dimensions.height}px`,
              transformStyle: "preserve-3d",
              transform: `translateZ(0px) ${isPressed ? "translateY(1px) scale(0.98)" : "translateY(0) scale(1)"}`,
              zIndex: 10,
            }}
          >
            <div
              style={{
                height: `${dimensions.height}px`,
                width: `${dimensions.width}px`,
                borderRadius: "100px",
                boxShadow: isPressed
                  ? "0 0 0 1px rgba(0, 0, 0, 0.5), 0 1px 2px rgba(0, 0, 0, 0.3)"
                  : isHovered
                    ? "0 0 0 1px rgba(0, 0, 0, 0.4), 0 12px 6px rgba(0, 0, 0, 0.05), 0 4px 4px rgba(0, 0, 0, 0.15)"
                    : "0 0 0 1px rgba(0, 0, 0, 0.3), 0 20px 12px rgba(0, 0, 0, 0.08), 0 2px 5px rgba(0, 0, 0, 0.15)",
                background: "rgb(0 0 0 / 0)",
              }}
            >
              <div
                ref={shaderRef}
                className="shader-container-exploded"
                style={{
                  borderRadius: "100px",
                  overflow: "hidden",
                  position: "relative",
                  width: `${dimensions.shaderWidth}px`,
                  maxWidth: `${dimensions.shaderWidth}px`,
                  height: `${dimensions.shaderHeight}px`,
                  background:
                    "linear-gradient(120deg, #14532d, #f97316 45%, #e8f4eb)",
                }}
              />
            </div>
          </div>

          <button
            ref={buttonRef}
            type="button"
            disabled={disabled}
            onClick={handleClick}
            onMouseEnter={() => {
              setIsHovered(true);
              if (shaderUnmountTimer.current !== null) {
                window.clearTimeout(shaderUnmountTimer.current);
                shaderUnmountTimer.current = null;
              }
              mountShader();
              shaderMount.current?.setSpeed?.(1);
            }}
            onMouseLeave={() => {
              setIsHovered(false);
              setIsPressed(false);
              shaderMount.current?.setSpeed?.(0.6);
              shaderUnmountTimer.current = window.setTimeout(() => {
                shaderMount.current?.destroy?.();
                shaderMount.current = null;
                shaderUnmountTimer.current = null;
              }, 400);
            }}
            onMouseDown={() => setIsPressed(true)}
            onMouseUp={() => setIsPressed(false)}
            style={{
              position: "absolute",
              inset: 0,
              width: `${dimensions.width}px`,
              height: `${dimensions.height}px`,
              background: "transparent",
              border: "none",
              cursor: disabled ? "not-allowed" : "pointer",
              outline: "none",
              zIndex: 40,
              transformStyle: "preserve-3d",
              transform: "translateZ(25px)",
              overflow: "hidden",
              borderRadius: "100px",
              opacity: disabled ? 0.48 : 1,
            }}
            aria-label={label}
          >
            {ripples.map((ripple) => (
              <span
                key={ripple.id}
                style={{
                  position: "absolute",
                  left: `${ripple.x}px`,
                  top: `${ripple.y}px`,
                  width: "20px",
                  height: "20px",
                  borderRadius: "50%",
                  background:
                    "radial-gradient(circle, rgba(255,255,255,.4), transparent 70%)",
                  pointerEvents: "none",
                  animation: "ripple-animation 0.6s ease-out",
                }}
              />
            ))}
          </button>
        </div>
      </div>
    </div>
  );
}
