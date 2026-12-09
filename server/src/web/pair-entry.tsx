import { render } from "@solidjs/web";
import { PairCard } from "./components/PairCard";
import "./styles/pair.css";

export function mount(root: HTMLElement): () => void {
  document.title = "Send configuration — DevCTL";
  return render(() => <PairCard />, root);
}
