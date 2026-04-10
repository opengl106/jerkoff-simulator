import { useCallback, useEffect, useRef, type PointerEvent } from "react";
import type { MutableRefObject } from "react";
import Matter from "matter-js";

const { Engine, World, Bodies, Body, Constraint, Composite, Events } = Matter;

export type SubProps = {
  /** Parent-owned ref; Stick assigns the Matter engine after mount for canvas rendering in PivotStickGame. */
  engineRef: MutableRefObject<Matter.Engine | null>;
  subWidth: number;
  subHeight: number;
  /** Full length of the stick (px) */
  stickLength: number;
  stickThickness: number;
  /** Only report axial/perp/angle when projection lies in [0, axialWindowLength] from fulcrum */
  axialWindowLength: number;
  /** Scale for drag force: F ≈ k * |perp| applied each tick while dragging */
  dragForcePerPx: number;
  pivotX?: number;
  pivotY?: number;
  /**
   * Called whenever derived mouse-vs-stick state changes (e.g. each frame while sim runs).
   * Use this from the parent for HUD/debug UI without exposing refs from Stick.
   */
  onMouseStateChange?: (state: StickMouseState) => void;
};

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

export function Stick({
  engineRef,
  subWidth,
  subHeight,
  stickLength,
  stickThickness,
  axialWindowLength,
  dragForcePerPx,
  pivotX = subWidth * 0.35,
  pivotY = subHeight * 0.75,
  onMouseStateChange,
}: SubProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef<Matter.Body | null>(null);
  const rafRef = useRef<number>(0);
  const mouseRef = useRef({ x: pivotX, y: pivotY, down: false });

  const syncMouseState = useCallback(
    (stick: Matter.Body | null) => {
      if (!stick) return;
      const m = mouseRef.current;
      const { axialAlongStick, perpendicular, angleRad } = mouseVsStick(m.x, m.y, stick, stickLength);
      const inAxialWindow =
        axialAlongStick >= 0 && axialAlongStick <= axialWindowLength;
      const next: StickMouseState = inAxialWindow
        ? {
            active: true,
            axialAlongStick,
            perpendicular,
            angleRad,
            angleDeg: (angleRad * 180) / Math.PI,
          }
        : { active: false };
      onMouseStateChange?.(next);
    },
    [stickLength, axialWindowLength, onMouseStateChange]
  );

  useEffect(() => {
    const engine = Engine.create({ gravity: { x: 0, y: 1, scale: 0.001 } });
    engineRef.current = engine;
    const { world } = engine;

    const wallThickness = 40;
    const walls = [
      Bodies.rectangle(subWidth / 2, -wallThickness / 2, subWidth + wallThickness * 2, wallThickness, {
        isStatic: true,
      }),
      Bodies.rectangle(subWidth / 2, subHeight + wallThickness / 2, subWidth + wallThickness * 2, wallThickness, {
        isStatic: true,
      }),
      Bodies.rectangle(-wallThickness / 2, subHeight / 2, wallThickness, subHeight + wallThickness * 2, {
        isStatic: true,
      }),
      Bodies.rectangle(subWidth + wallThickness / 2, subHeight / 2, wallThickness, subHeight + wallThickness * 2, {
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
    engineRef,
    subWidth,
    subHeight,
    pivotX,
    pivotY,
    stickLength,
    stickThickness,
    axialWindowLength,
    dragForcePerPx,
    syncMouseState,
  ]);

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const el = containerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    mouseRef.current.x = e.clientX - r.left;
    mouseRef.current.y = e.clientY - r.top;
    syncMouseState(stickRef.current);
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    mouseRef.current.down = true;
    onPointerMove(e);
  };

  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    mouseRef.current.down = false;
    (e.target as HTMLElement).releasePointerCapture(e.pointerId);
  };

  return (
    <div
      ref={containerRef}
      onPointerMove={onPointerMove}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerLeave={() => {
        mouseRef.current.down = false;
      }}
      style={{
        width: "100%",
        height: "100%",
        position: "relative",
        touchAction: "none",
        cursor: "grab",
      }}
    />
  );
}
