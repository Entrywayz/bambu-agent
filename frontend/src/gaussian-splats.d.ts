declare module "@mkkellogg/gaussian-splats-3d" {
  export class Viewer {
    constructor(options?: Record<string, any>);
    init(): Promise<void>;
    addSplatScene(path: string, options?: Record<string, any>): Promise<void>;
    addSplatScenes(scenes: any[], options?: Record<string, any>): Promise<void>;
    start(): void;
    update(): void;
    render(): void;
    dispose(): void;
  }
  export const RenderMode: Record<string, any>;
  export const SceneFormat: Record<string, any>;
}
