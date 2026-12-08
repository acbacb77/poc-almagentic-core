import { Composition } from "remotion";
import { Demo, duracionTotal } from "./Demo";
import { FPS } from "./tema";

export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="DemoConVoz" component={Demo} width={1920} height={1080} fps={FPS} durationInFrames={duracionTotal()} defaultProps={{ conVoz: true }} />
    <Composition id="DemoSinVoz" component={Demo} width={1920} height={1080} fps={FPS} durationInFrames={duracionTotal()} defaultProps={{ conVoz: false }} />
  </>
);
