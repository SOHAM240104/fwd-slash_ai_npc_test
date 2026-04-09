import { Graphics } from "pixi.js";
import { useCallback } from "react";

type StickmanProps = {
  x: number;
  y: number;
  color: number;
  facing: "left" | "right";
  pose?: "idle" | "run" | "jump" | "punch" | "kick" | "block" | "dash";
};

export const Stickman = ({ x, y, color, facing, pose = "idle" }: StickmanProps) => {
  const drawStickman = useCallback(
    (g: Graphics) => {
      const dir = facing === "right" ? 1 : -1;
      const isAttackPose = pose === "punch" || pose === "kick";
      const armReach = pose === "punch" ? 22 : pose === "kick" ? 18 : 14;
      const rearArmLift = pose === "block" ? -30 : -16;
      const bodyTilt = pose === "dash" ? 5 * dir : 0;
      const jumpLift = pose === "jump" ? -16 : 0;
      const legStride = pose === "run" ? 18 : pose === "dash" ? 22 : 12;

      g.clear();
      g.stroke({ width: 4, color });

      // Head
      g.circle(x + bodyTilt, y - 42 + jumpLift, 10);
      g.stroke();

      // Body
      g.moveTo(x, y - 32 + jumpLift);
      g.lineTo(x + bodyTilt, y - 6 + jumpLift);
      g.stroke();

      // Arms
      g.moveTo(x, y - 24 + jumpLift);
      g.lineTo(x + armReach * dir, y + (isAttackPose ? -24 : -16) + jumpLift);
      g.moveTo(x, y - 24 + jumpLift);
      g.lineTo(x - 14 * dir, y + rearArmLift + jumpLift);
      g.stroke();

      // Legs
      g.moveTo(x + bodyTilt, y - 6 + jumpLift);
      g.lineTo(x + legStride * dir, y + 14 + jumpLift);
      g.moveTo(x + bodyTilt, y - 6 + jumpLift);
      g.lineTo(x - legStride * dir, y + (pose === "kick" ? 4 : 14) + jumpLift);
      g.stroke();
    },
    [color, facing, pose, x, y],
  );

  return <pixiGraphics draw={drawStickman} />;
};
