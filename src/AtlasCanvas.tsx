import { useEffect, useRef } from "react";
import type { PointerEvent } from "react";
import { countries, type Adventure } from "./data";

type Props = {
  adventures: Adventure[];
  projection: "globe" | "flat";
  onSelectTrip: (trip: Adventure) => void;
  onSelectCountry: (code: string) => void;
};

const continents: number[][][] = [
  [[-168, 70], [-145, 67], [-126, 54], [-124, 42], [-111, 31], [-98, 18], [-83, 9], [-77, 25], [-60, 47], [-80, 57], [-105, 73]],
  [[-73, 12], [-55, 7], [-42, -8], [-50, -22], [-67, -55], [-76, -35], [-81, -6]],
  [[-11, 72], [25, 70], [42, 56], [29, 42], [38, 29], [18, 12], [9, -35], [-2, -34], [-16, -3], [-18, 28], [-7, 46]],
  [[32, 71], [64, 69], [95, 78], [133, 59], [166, 61], [156, 47], [132, 42], [121, 24], [108, 6], [91, 9], [78, 28], [58, 24], [41, 38], [28, 57]],
  [[-10, 36], [14, 37], [35, 29], [50, 11], [42, -10], [31, -34], [18, -35], [5, -4], [-7, 14]],
  [[112, -11], [132, -10], [153, -24], [145, -40], [118, -35]],
  [[-48, 82], [-23, 80], [-19, 62], [-43, 59], [-54, 72]],
];

const project = (lon: number, lat: number, width: number, height: number, rotation: number, mode: "globe" | "flat") => {
  if (mode === "flat") return { x: ((lon + 180) / 360) * width, y: ((90 - lat) / 180) * height, visible: true };
  const longitude = ((lon + rotation) * Math.PI) / 180;
  const latitude = (lat * Math.PI) / 180;
  const cosLat = Math.cos(latitude);
  const x = cosLat * Math.sin(longitude);
  const y = Math.sin(latitude);
  const z = cosLat * Math.cos(longitude);
  const radius = Math.min(width, height) * 0.43;
  return { x: width / 2 + x * radius, y: height / 2 - y * radius, visible: z > -0.02 };
};

export function AtlasCanvas({ adventures, projection, onSelectTrip, onSelectCountry }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rotationRef = useRef(-18);
  const dragRef = useRef<{ x: number; y: number; rotation: number } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    const context = canvas?.getContext("2d");
    if (!canvas || !parent || !context) return;

    let frame = 0;
    const draw = () => {
      const { width, height } = parent.getBoundingClientRect();
      const scale = window.devicePixelRatio || 1;
      canvas.width = width * scale;
      canvas.height = height * scale;
      context.setTransform(scale, 0, 0, scale, 0, 0);
      context.clearRect(0, 0, width, height);
      const cx = width / 2;
      const cy = height / 2;
      const radius = Math.min(width, height) * 0.43;
      const dark = document.documentElement.classList.contains("dark");
      const sea = context.createRadialGradient(cx - radius * 0.28, cy - radius * 0.38, radius * 0.08, cx, cy, radius * 1.12);
      sea.addColorStop(0, dark ? "#1c3440" : "#1c3c4b");
      sea.addColorStop(0.65, "#122a37");
      sea.addColorStop(1, "#0b1925");

      if (projection === "globe") {
        context.beginPath();
        context.arc(cx, cy, radius, 0, Math.PI * 2);
        context.fillStyle = sea;
        context.shadowBlur = 48;
        context.shadowColor = "rgba(102, 166, 180, .24)";
        context.fill();
        context.shadowBlur = 0;
        context.save();
        context.beginPath();
        context.arc(cx, cy, radius, 0, Math.PI * 2);
        context.clip();
      } else {
        context.fillStyle = "#0e202d";
        context.fillRect(0, 0, width, height);
      }

      const gridColor = "rgba(201, 220, 216, .11)";
      context.strokeStyle = gridColor;
      context.lineWidth = 0.75;
      for (let lat = -60; lat <= 60; lat += 30) {
        context.beginPath();
        for (let lon = -180; lon <= 180; lon += 4) {
          const point = project(lon, lat, width, height, rotationRef.current, projection);
          if (point.visible) lon === -180 ? context.moveTo(point.x, point.y) : context.lineTo(point.x, point.y);
          else context.moveTo(point.x, point.y);
        }
        context.stroke();
      }
      for (let lon = -150; lon <= 180; lon += 30) {
        context.beginPath();
        let started = false;
        for (let lat = -88; lat <= 88; lat += 3) {
          const point = project(lon, lat, width, height, rotationRef.current, projection);
          if (point.visible) {
            if (!started) context.moveTo(point.x, point.y);
            else context.lineTo(point.x, point.y);
            started = true;
          } else started = false;
        }
        context.stroke();
      }

      for (const polygon of continents) {
        context.beginPath();
        let drawing = false;
        for (const [lon, lat] of polygon) {
          const point = project(lon, lat, width, height, rotationRef.current, projection);
          if (!point.visible) {
            drawing = false;
            continue;
          }
          if (!drawing) {
            context.moveTo(point.x, point.y);
            drawing = true;
          } else context.lineTo(point.x, point.y);
        }
        context.closePath();
        context.fillStyle = "rgba(204, 218, 198, .78)";
        context.fill();
        context.strokeStyle = "rgba(236, 232, 207, .35)";
        context.lineWidth = 0.8;
        context.stroke();
      }

      const now = new Date();
      const sunLongitude = ((now.getUTCHours() + now.getUTCMinutes() / 60) / 24) * 360 - 180;
      const sun = project(sunLongitude, 0, width, height, rotationRef.current, projection);
      if (sun.visible) {
        const glow = context.createRadialGradient(sun.x, sun.y, 0, sun.x, sun.y, projection === "globe" ? radius : 230);
        glow.addColorStop(0, "rgba(243, 181, 115, .18)");
        glow.addColorStop(1, "rgba(10, 23, 34, 0)");
        context.fillStyle = glow;
        context.fillRect(0, 0, width, height);
      }

      for (const [index, trip] of adventures.entries()) {
        const [lat, lon] = trip.coordinates;
        const point = project(lon, lat, width, height, rotationRef.current, projection);
        if (!point.visible) continue;
        const pulse = 4 + Math.sin(Date.now() / 550 + index) * 1.2;
        context.beginPath();
        context.arc(point.x, point.y, pulse + 4, 0, Math.PI * 2);
        context.fillStyle = "rgba(206, 112, 82, .18)";
        context.fill();
        context.beginPath();
        context.arc(point.x, point.y, 4, 0, Math.PI * 2);
        context.fillStyle = trip.status === "visited" ? "#a8d1ad" : "#e68d69";
        context.fill();
        context.strokeStyle = "#f8f2e8";
        context.lineWidth = 1.5;
        context.stroke();
      }
      for (const country of countries) {
        const point = project(country.lon, country.lat, width, height, rotationRef.current, projection);
        if (!point.visible) continue;
        context.beginPath();
        context.arc(point.x, point.y, 3.3, 0, Math.PI * 2);
        context.fillStyle = "rgba(248, 239, 218, .84)";
        context.fill();
        context.strokeStyle = "rgba(17, 35, 44, .75)";
        context.lineWidth = 1;
        context.stroke();
      }
      if (projection === "globe") context.restore();

      context.fillStyle = "rgba(244, 237, 226, .56)";
      context.font = "10px 'JetBrains Mono', monospace";
      context.letterSpacing = "1px";
      context.fillText(`${now.toISOString().slice(11, 19)} UTC  ·  LIVE ORBITAL VIEW`, 22, height - 23);
    };
    const animate = () => {
      draw();
      frame = requestAnimationFrame(animate);
    };
    animate();
    const resize = new ResizeObserver(draw);
    resize.observe(parent);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
    };
  }, [adventures, projection]);

  const onPointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    dragRef.current = { x: event.clientX, y: event.clientY, rotation: rotationRef.current };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current || projection !== "globe") return;
    rotationRef.current = dragRef.current.rotation + (event.clientX - dragRef.current.x) * 0.42;
  };
  const onPointerUp = (event: PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag || Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 7) return;
    const rect = event.currentTarget.getBoundingClientRect();
    let closest: { trip: Adventure; distance: number } | undefined;
    for (const trip of adventures) {
      const point = project(trip.coordinates[1], trip.coordinates[0], rect.width, rect.height, rotationRef.current, projection);
      const distance = Math.hypot(point.x - (event.clientX - rect.left), point.y - (event.clientY - rect.top));
      if (point.visible && distance < 20 && (!closest || distance < closest.distance)) closest = { trip, distance };
    }
    if (closest) onSelectTrip(closest.trip);
    else {
      const country = countries.map((item) => {
        const point = project(item.lon, item.lat, rect.width, rect.height, rotationRef.current, projection);
        return { item, point, distance: Math.hypot(point.x - (event.clientX - rect.left), point.y - (event.clientY - rect.top)) };
      }).filter(({ point, distance }) => point.visible && distance < 13).sort((a, b) => a.distance - b.distance)[0];
      if (country) onSelectCountry(country.item.code);
    }
  };

  return (
    <canvas
      ref={canvasRef}
      className="atlas-canvas"
      aria-label={`${projection === "globe" ? "Interactive globe" : "Flat world map"} showing your expeditions`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
    />
  );
}
