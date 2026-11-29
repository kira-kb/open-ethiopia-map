import { Request, Response } from "express";

interface MetricsExporter {
  render(): string;
}

export class MetricsController {
  constructor(private readonly exporter: MetricsExporter) {}

  expose(_req: Request, res: Response): void {
    res.status(200);
    res.set("Content-Type", "text/plain; version=0.0.4; charset=utf-8");
    res.set("Cache-Control", "no-store");
    res.send(this.exporter.render());
  }
}
