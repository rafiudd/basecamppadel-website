import { ImageResponse } from "next/og";
import { BrandMark } from "@/lib/brandMark";
import { BPS } from "@/content/bps2027";
import { rupiahShort, totalPrizeMoney } from "@/lib/bps";

export const alt = BPS.metaTitle;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OgImage() {
  const chips = ["3 edisi · Jan–Mar 2027", "Beginner – Upper Beginner", `Hadiah ${rupiahShort(totalPrizeMoney())} + trofi`];
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          background: "radial-gradient(circle at 85% 15%, #2d2680 0%, #1B1650 55%, #120f3a 100%)",
          color: "#FBF7F1",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <BrandMark size={64} />
          <div style={{ display: "flex", fontSize: 30, fontWeight: 700, letterSpacing: 2 }}>
            BASECAMP&nbsp;<span style={{ color: "#FF5A3C" }}>PADEL</span>
          </div>
          <div style={{ display: "flex", marginLeft: "auto", fontSize: 22, color: "rgba(251,247,241,0.7)" }}>presented by {BPS.presentedBy.name}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 26, fontWeight: 700, color: "#FFD43B", letterSpacing: 3 }}>SERIES PERTAMA DI PURWOKERTO</div>
          <div style={{ display: "flex", fontSize: 92, fontWeight: 800, lineHeight: 1, marginTop: 14 }}>Basecamp Padel</div>
          <div style={{ display: "flex", fontSize: 92, fontWeight: 800, lineHeight: 1 }}>
            <span style={{ color: "#FF5A3C" }}>Series</span>&nbsp;2027
          </div>
        </div>
        <div style={{ display: "flex", gap: 14 }}>
          {chips.map((c, i) => (
            <div
              key={c}
              style={{
                display: "flex",
                padding: "12px 22px",
                borderRadius: 999,
                fontSize: 24,
                fontWeight: 700,
                background: i === 2 ? "#FF5A3C" : "rgba(251,247,241,0.12)",
                color: "#FBF7F1",
              }}
            >
              {c}
            </div>
          ))}
        </div>
      </div>
    ),
    { ...size },
  );
}
