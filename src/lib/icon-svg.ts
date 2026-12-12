/** App icon: a white house with a coin, on indigo. Used for the favicon and phone home-screen icons. */
export const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="112" fill="#4f46e5"/>
  <path d="M256 104 92 236h44v168h240V236h44z" fill="#fff"/>
  <circle cx="256" cy="304" r="62" fill="#fbbf24"/>
  <circle cx="256" cy="304" r="38" fill="none" stroke="#d97706" stroke-width="12"/>
</svg>`;

export const ICON_DATA_URI = `data:image/svg+xml;base64,${Buffer.from(ICON_SVG).toString("base64")}`;
