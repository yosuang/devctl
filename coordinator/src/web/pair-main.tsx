import { render } from "@solidjs/web";
import { PairCard } from "./components/PairCard";
import "./styles/pair.css";

const root = document.getElementById("root");
if (root) {
  render(() => <PairCard />, root);
}
