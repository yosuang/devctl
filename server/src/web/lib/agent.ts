import { createAgent, registerTools } from "@ui-sdk/solid/agent";

export function connectWebMcp(): () => void {
  const agent = createAgent({
    allow: (step) => !step.confirm,
  });
  return registerTools(agent, {
    allow: () => true,
  });
}
