import { useEffect, useRef, useState, type MutableRefObject } from "react";
import Matter from "matter-js";
import { Stick, type StickMouseState } from "./components/Stick";

const { Composite } = Matter;

type Props = {
  /** Full canvas size (px). */
  width: number;
  height: number;
  /** Stick physics and hit target live in this sub-rectangle (px). */
  subWidth: number;
  subHeight: number;
  /** Position of the stick sub-area inside the canvas (px). */
  offsetX?: number;
  offsetY?: number;
  /** Full length of the stick (px) */
  stickLength: number;
  stickThickness: number;
  /** Only report axial/perp/angle when projection lies in [0, axialWindowLength] from fulcrum */
  axialWindowLength: number;
  /** Scale for drag force: F ≈ k * |perp| applied each tick while dragging */
  dragForcePerPx: number;
  pivotX?: number;
  pivotY?: number;
};

/**
 * Renders the shared game canvas: clears full buffer, draws stick sub-area background, then Matter bodies
 * for the stick engine in sub-coordinates translated by (offsetX, offsetY).
 * Add more draw passes here for other worlds on the same canvas.
 */
function GameCanvas({
  engineRef,
  width,
  height,
  offsetX,
  offsetY,
  subWidth,
  subHeight,
}: {
  engineRef: MutableRefObject<Matter.Engine | null>;
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
  subWidth: number;
  subHeight: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let id = 0;
    const draw = () => {
      const canvas = canvasRef.current;
      const engine = engineRef.current;
      if (!canvas || !engine) {
        id = requestAnimationFrame(draw);
        return;
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);

      ctx.save();
      ctx.fillStyle = "#f6f8fa";
      ctx.strokeStyle = "#d0d7de";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.rect(offsetX, offsetY, subWidth, subHeight);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.translate(offsetX, offsetY);
      const bodies = Composite.allBodies(engine.world);
      for (const b of bodies) {
        if (b.render?.visible === false) continue;
        const verts = b.vertices;
        ctx.beginPath();
        ctx.moveTo(verts[0].x, verts[0].y);
        for (let i = 1; i < verts.length; i++) ctx.lineTo(verts[i].x, verts[i].y);
        ctx.closePath();
        ctx.fillStyle = b.isStatic ? "#9aa7b4" : "#3d6df0";
        ctx.fill();
        ctx.strokeStyle = "#1a2a44";
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.restore();

      id = requestAnimationFrame(draw);
    };
    id = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(id);
  }, [engineRef, width, height, offsetX, offsetY, subWidth, subHeight]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      style={{
        position: "absolute",
        inset: 0,
        display: "block",
        width: "100%",
        height: "100%",
        pointerEvents: "none",
      }}
    />
  );
}

export function PivotStickGame({
  width,
  height,
  subWidth,
  subHeight,
  offsetX = 0,
  offsetY = 0,
  stickLength,
  stickThickness,
  axialWindowLength,
  dragForcePerPx,
  pivotX = subWidth * 0.35,
  pivotY = subHeight * 0.85,
}: Props) {
  const stickEngineRef = useRef<Matter.Engine | null>(null);
  const [mouseState, setMouseState] = useState<StickMouseState>({ active: false });

  return (
    <div>
      <div
        style={{
          width,
          height,
          position: "relative",
          border: "1px solid #ccc",
          borderRadius: 8,
          overflow: "hidden",
        }}
      >
        <GameCanvas
          engineRef={stickEngineRef}
          width={width}
          height={height}
          offsetX={offsetX}
          offsetY={offsetY}
          subWidth={subWidth}
          subHeight={subHeight}
        />
        <div
          style={{
            position: "absolute",
            left: offsetX,
            top: offsetY,
            width: subWidth,
            height: subHeight,
          }}
        >
          <Stick
            engineRef={stickEngineRef}
            subWidth={subWidth}
            subHeight={subHeight}
            stickLength={stickLength}
            stickThickness={stickThickness}
            axialWindowLength={axialWindowLength}
            dragForcePerPx={dragForcePerPx}
            pivotX={pivotX}
            pivotY={pivotY}
            onMouseStateChange={setMouseState}
          />
        </div>
      </div>
      <pre
        style={{
          marginTop: 12,
          fontSize: 13,
          padding: 12,
          background: "#111",
          color: "#e0e0e0",
          borderRadius: 8,
          maxWidth: width,
        }}
      >
        {mouseState.active
          ? [
              `axial (along stick from fulcrum): ${mouseState.axialAlongStick.toFixed(1)} px`,
              `perpendicular (signed): ${mouseState.perpendicular.toFixed(1)} px`,
              `angle: ${mouseState.angleDeg.toFixed(2)}° (${mouseState.angleRad.toFixed(4)} rad)`,
            ].join("\n")
          : "Mouse not in axial window (0 … axialWindowLength along stick from fulcrum). \n\n\n"}
      </pre>
    </div>
  );
}
