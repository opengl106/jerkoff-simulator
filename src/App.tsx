import { PivotStickGame } from "./PivotStickGame";

export function App() {
  return (
    <div style={{ padding: 16, fontFamily: "system-ui, sans-serif" }}>
      <h1 style={{ margin: "0 0 12px", fontSize: 18 }}>Pivoted stick (Matter.js)</h1>
      <p style={{ margin: "0 0 12px", color: "#444", maxWidth: 560 }}>
        Drag near the stick to push it. Readouts update only while the mouse projection lies within the
        axial window along the bar from the fulcrum.
      </p>
      <PivotStickGame
        width={1280}
        height={720}
        subWidth={360}
        subHeight={300}
        offsetX={720}
        offsetY={420}
        stickLength={220}
        stickThickness={14}
        axialWindowLength={220}
        dragForcePerPx={0.00008}
      />
    </div>
  );
}
