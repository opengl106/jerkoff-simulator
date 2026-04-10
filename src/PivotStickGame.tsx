import Matter from "matter-js";
import { useCallback, useEffect, useRef, useState } from "react";

const { Engine, World, Bodies, Body, Constraint, Composite, Events } = Matter;

export type StickMouseState =
  | {
      active: true;
      /** Signed distance along stick axis from fulcrum to closest point on stick segment (meters in sim space = px) */
      axialAlongStick: number;
      /** Signed perpendicular distance from mouse to stick line (px) */
      perpendicular: number;
      /** Stick orientation in radians */
      angleRad: number;
      angleDeg: number;
    }
  | { active: false };

type Props = {
  width: number;
  height: number;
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

function rotateVector(x: number, y: number, angle: number) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return { x: x * c - y * s, y: x * s + y * c };
}

/**
 * Stick body: rectangle along local +x from -L/2 to +L/2; fulcrum at local (-L/2, 0).
 */
function getFulcrumWorld(stick: Matter.Body, length: number) {
  const off = rotateVector(-length / 2, 0, stick.angle);
  return { x: stick.position.x + off.x, y: stick.position.y + off.y };
}

function stickAxisUnit(stick: Matter.Body) {
  return rotateVector(1, 0, stick.angle);
}

/**
 * Project mouse onto infinite stick line; return axial s and signed perp h from fulcrum along segment logic.
 */
function mouseVsStick(
  mouseX: number,
  mouseY: number,
  stick: Matter.Body,
  length: number
) {
  const P = getFulcrumWorld(stick, length);
  const d = stickAxisUnit(stick);
  const vx = mouseX - P.x;
  const vy = mouseY - P.y;
  const axialAlongStick = vx * d.x + vy * d.y;
  const perpendicular = vx * -d.y + vy * d.x;
  return { axialAlongStick, perpendicular, angleRad: stick.angle };
}

export function PivotStickGame({
  width,
  height,
  stickLength,
  stickThickness,
  axialWindowLength,
  dragForcePerPx,
  pivotX = width * 0.35,
  pivotY = height * 0.35,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<Matter.Engine | null>(null);
  const stickRef = useRef<Matter.Body | null>(null);
  const rafRef = useRef<number>(0);
  const mouseRef = useRef({ x: pivotX, y: pivotY, down: false });

  const [mouseState, setMouseState] = useState<StickMouseState>({ active: false });

  const syncMouseState = useCallback(
    (stick: Matter.Body | null) => {
      if (!stick) return;
      const m = mouseRef.current;
      const { axialAlongStick, perpendicular, angleRad } = mouseVsStick(m.x, m.y, stick, stickLength);
      const inAxialWindow =
        axialAlongStick >= 0 && axialAlongStick <= axialWindowLength;
      if (inAxialWindow) {
        setMouseState({
          active: true,
          axialAlongStick,
          perpendicular,
          angleRad,
          angleDeg: (angleRad * 180) / Math.PI,
        });
      } else {
        setMouseState({ active: false });
      }
    },
    [stickLength, axialWindowLength]
  );

  useEffect(() => {
    const engine = Engine.create({ gravity: { x: 0, y: 1, scale: 0.001 } });
    engineRef.current = engine;
    const { world } = engine;

    const wallThickness = 40;
    const walls = [
      Bodies.rectangle(width / 2, -wallThickness / 2, width + wallThickness * 2, wallThickness, {
        isStatic: true,
      }),
      Bodies.rectangle(width / 2, height + wallThickness / 2, width + wallThickness * 2, wallThickness, {
        isStatic: true,
      }),
      Bodies.rectangle(-wallThickness / 2, height / 2, wallThickness, height + wallThickness * 2, {
        isStatic: true,
      }),
      Bodies.rectangle(width + wallThickness / 2, height / 2, wallThickness, height + wallThickness * 2, {
        isStatic: true,
      }),
    ];
    World.add(world, walls);

    const stick = Bodies.rectangle(
      pivotX + stickLength / 2,
      pivotY,
      stickLength,
      stickThickness,
      {
        frictionAir: 0.02,
        density: 0.002,
        chamfer: { radius: stickThickness * 0.25 },
      }
    );
    stickRef.current = stick;

    const pivotConstraint = Constraint.create({
      bodyA: stick,
      pointA: { x: -stickLength / 2, y: 0 },
      pointB: { x: pivotX, y: pivotY },
      stiffness: 1,
      length: 0,
    });

    World.add(world, [stick, pivotConstraint]);

    const beforeUpdate = () => {
      const body = stickRef.current;
      if (!body) return;
      const m = mouseRef.current;
      if (!m.down) return;

      const { axialAlongStick, perpendicular } = mouseVsStick(m.x, m.y, body, stickLength);
      if (axialAlongStick < 0 || axialAlongStick > axialWindowLength) return;

      const P = getFulcrumWorld(body, stickLength);
      const d = stickAxisUnit(body);
      const applyX = P.x + axialAlongStick * d.x;
      const applyY = P.y + axialAlongStick * d.y;

      const px = -d.y;
      const py = d.x;
      const mag = dragForcePerPx * perpendicular;
      Body.applyForce(body, { x: applyX, y: applyY }, { x: px * mag, y: py * mag });
    };

    Events.on(engine, "beforeUpdate", beforeUpdate);

    const loop = () => {
      Engine.update(engine, 1000 / 60);
      syncMouseState(stickRef.current);
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafRef.current);
      Events.off(engine, "beforeUpdate", beforeUpdate);
      Composite.clear(world, false);
      Engine.clear(engine);
      engineRef.current = null;
      stickRef.current = null;
    };
  }, [
    width,
    height,
    pivotX,
    pivotY,
    stickLength,
    stickThickness,
    axialWindowLength,
    dragForcePerPx,
    syncMouseState,
  ]);

  const onPointerMove = (e: React.PointerEvent) => {
    const el = containerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    mouseRef.current.x = e.clientX - r.left;
    mouseRef.current.y = e.clientY - r.top;
    syncMouseState(stickRef.current);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    mouseRef.current.down = true;
    onPointerMove(e);
  };

  const onPointerUp = (e: React.PointerEvent) => {
    mouseRef.current.down = false;
    (e.target as HTMLElement).releasePointerCapture(e.pointerId);
  };

  return (
    <div>
      <div
        ref={containerRef}
        onPointerMove={onPointerMove}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerLeave={() => {
          mouseRef.current.down = false;
        }}
        style={{
          width,
          height,
          position: "relative",
          touchAction: "none",
          border: "1px solid #ccc",
          borderRadius: 8,
          overflow: "hidden",
          background: "#f6f8fa",
        }}
      >
        <MatterRenderProxy engineRef={engineRef} width={width} height={height} />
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
          : "Mouse not in axial window (0 … axialWindowLength along stick from fulcrum)."}
      </pre>
    </div>
  );
}

/** Minimal canvas renderer: React owns the loop; we only draw current bodies each frame via engine state. */
function MatterRenderProxy({
  engineRef,
  width,
  height,
}: {
  engineRef: React.MutableRefObject<Matter.Engine | null>;
  width: number;
  height: number;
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
      ctx.save();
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
  }, [engineRef, width, height]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      style={{ display: "block", width: "100%", height: "100%", cursor: "grab" }}
    />
  );
}
