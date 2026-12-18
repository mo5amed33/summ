import { ImageResponse } from "next/og";
import { SummImageMark } from "@/components/summ-image-mark";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#0B1730",
        }}
      >
        <SummImageMark size={150} />
      </div>
    ),
    size,
  );
}
