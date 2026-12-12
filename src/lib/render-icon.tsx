import { ImageResponse } from "next/og";
import { ICON_DATA_URI } from "./icon-svg";

export function renderIcon(size: number) {
  return new ImageResponse(
    (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={ICON_DATA_URI} width={size} height={size} alt="" />
    ),
    { width: size, height: size },
  );
}
