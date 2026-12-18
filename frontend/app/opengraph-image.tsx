import { ImageResponse } from "next/og";
import { SummImageMark } from "@/components/summ-image-mark";

export const alt = "SUMM — فرصتك الجاية مش هتضيع منك";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 64,
          position: "relative",
          overflow: "hidden",
          backgroundColor: "#0B1730",
          color: "#FFFFFF",
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            position: "absolute",
            width: 560,
            height: 560,
            right: -190,
            top: -250,
            borderRadius: 999,
            backgroundColor: "#5B3DF5",
            opacity: 0.28,
          }}
        />
        <div
          style={{
            position: "absolute",
            width: 520,
            height: 520,
            left: -210,
            bottom: -290,
            borderRadius: 999,
            backgroundColor: "#00A99D",
            opacity: 0.22,
          }}
        />
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 360,
            height: 360,
            borderRadius: 88,
            border: "2px solid rgba(255,255,255,0.16)",
            backgroundColor: "rgba(255,255,255,0.06)",
          }}
        >
          <SummImageMark size={300} />
        </div>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-start",
            gap: 28,
          }}
        >
          <div
            style={{
              display: "flex",
              fontSize: 132,
              fontWeight: 800,
              letterSpacing: 2,
              lineHeight: 1,
            }}
          >
            SUMM
          </div>
          <div
            style={{
              display: "flex",
              width: 330,
              height: 14,
              borderRadius: 999,
              backgroundImage:
                "linear-gradient(90deg, #5B3DF5 0%, #00A99D 100%)",
            }}
          />
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <div
              style={{
                width: 22,
                height: 22,
                borderRadius: 999,
                backgroundColor: "#5B3DF5",
              }}
            />
            <div
              style={{
                width: 150,
                height: 6,
                borderRadius: 999,
                backgroundColor: "rgba(255,255,255,0.42)",
              }}
            />
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 999,
                border: "7px solid #00A99D",
              }}
            />
          </div>
        </div>
      </div>
    ),
    size,
  );
}
