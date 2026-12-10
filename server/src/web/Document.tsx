import { HydrationScript, type JSX } from "@solidjs/web";
import { currentPathname, pageTitle, parseAppRoute } from "./lib/router";
import "./styles/tokens.css";

export interface DocumentProps {
  children?: JSX.Element;
}

export default function Document(props: DocumentProps) {
  const route = parseAppRoute(currentPathname());

  return (
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{pageTitle(route)}</title>
        <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
        <HydrationScript />
      </head>
      <body>{props.children}</body>
    </html>
  );
}
