import { render } from "@solidjs/web";
import { App } from "./App";
import { connectWebMcp } from "./lib/agent";
import "./styles/app.css";

connectWebMcp();

const root = document.getElementById("root");
if (root) {
  render(() => <App />, root);
}
