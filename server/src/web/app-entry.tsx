import { render } from "@solidjs/web";
import { App } from "./App";
import { connectWebMcp } from "./lib/agent";
import "./styles/app.css";

export function mount(root: HTMLElement): () => void {
  connectWebMcp();
  return render(() => <App />, root);
}
