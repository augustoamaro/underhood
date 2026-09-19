import { formatValue as f, type ExecutionEvent } from "./events";
export type EventDescription = {
  title: string;
  detail: string;
  label: string;
  tone: string;
  route: string[];
};
export function describeEvent(event?: ExecutionEvent): EventDescription {
  if (!event)
    return {
      title: "Let’s look under the hood.",
      detail:
        "Press Step to execute one small action. Watch where each value goes, and use Previous to look again.",
      label: "Ready to explore",
      tone: "violet",
      route: ["Code", "Memory", "Output"],
    };
  switch (event.type) {
    case "input-request":
      return {
        title: "Ask for an input.",
        detail:
          event.message ||
          "The program is waiting for a response. Enter text, or cancel to return null.",
        label: "Request input",
        tone: "blue",
        route: ["Code", "Program input"],
      };
    case "input-response":
      return {
        title:
          event.value === null
            ? "Input cancelled → null."
            : `Receive ${f(event.value)}.`,
        detail:
          "prompt returns text, even when you type digits. Number(...) can convert that text into a number.",
        label: "Receive input",
        tone: "blue",
        route: ["Program input", "Value"],
      };
    case "interpolate":
      return {
        title: "Build the template string.",
        detail:
          "Evaluate each ${…} expression, turn its result into text, and insert it between the fixed parts.",
        label: "Build string",
        tone: "blue",
        route: ["Values", "Insert into text", "String"],
      };
    case "declare":
      return {
        title: `Give ${event.name} a place in memory.`,
        detail: `${event.kind === "const" ? "Create a constant" : "Create a variable"} named ${event.name} and store ${f(event.value)} in it.`,
        label: "Declare variable",
        tone: "violet",
        route: [
          event.source.kind === "return"
            ? "Caller"
            : event.source.kind === "evaluation"
              ? "Expression"
              : "Code",
          "Memory",
        ],
      };
    case "read":
      return {
        title: `Read ${event.name} from memory.`,
        detail: `Its current value is ${f(event.value)}. JavaScript copies this value to use it; the variable stays in memory.`,
        label: "Read value",
        tone: "blue",
        route: ["Memory", "Expression"],
      };
    case "assign":
      return {
        title: `Update ${event.name}: ${f(event.previousValue)} → ${f(event.value)}.`,
        detail: `Store the new value in the same variable. ${event.name} now holds ${f(event.value)}.`,
        label: "Update value",
        tone: "amber",
        route: ["Expression", "Memory"],
      };
    case "evaluate":
      return {
        title: `${event.resolved} → ${f(event.value)}`,
        detail:
          "Bring the values together and apply the operator. The result can now be used by the next action.",
        label: "Evaluate expression",
        tone: "blue",
        route: ["Values", "Expression", "Result"],
      };
    case "condition":
      return {
        title: `${event.resolved} → ${event.result}`,
        detail: event.result
          ? `The condition is true. ${event.loopId ? "The loop can run another iteration." : "Execution will follow the if branch."}`
          : `The condition is false. ${event.loopId ? "Execution will leave the loop." : "Execution will skip the if branch."}`,
        label: "Check condition",
        tone: event.result ? "green" : "rose",
        route: ["Memory", "Condition", String(event.result)],
      };
    case "branch":
      return {
        title:
          event.branch === "skip"
            ? "Skip the block."
            : `Enter the ${event.branch === "then" ? "if" : "else"} branch.`,
        detail: "Only the selected branch runs. The other path is skipped.",
        label: "Choose a path",
        tone: "green",
        route: [
          "Condition",
          event.branch === "then"
            ? "If branch"
            : event.branch === "else"
              ? "Else branch"
              : "Next statement",
        ],
      };
    case "loop-initialize":
      return {
        title: "Set up the loop.",
        detail: "The initializer runs once, before the first condition check.",
        label: "Initialize loop",
        tone: "violet",
        route: ["Initialize", "Condition"],
      };
    case "loop-body-enter":
      return {
        title: `Enter iteration ${event.iteration}.`,
        detail:
          "The condition passed. Execute the statements inside the loop, in order.",
        label: "Enter loop body",
        tone: "green",
        route: ["Condition", "Body"],
      };
    case "loop-update":
      return {
        title: "Time to update the loop variable.",
        detail:
          "The body has finished. Run the update expression before checking the condition again.",
        label: "Loop update",
        tone: "amber",
        route: ["Body", "Update"],
      };
    case "loop-back":
      return {
        title: "Back to the condition.",
        detail:
          "Follow the execution arrow back up. JavaScript checks the condition again with the current values.",
        label: "Loop back",
        tone: "violet",
        route: [event.loopKind === "for" ? "Update" : "Body", "Condition"],
      };
    case "loop-exit":
      return {
        title: "Leave the loop.",
        detail: `The condition is false. The loop completed ${event.iteration} ${event.iteration === 1 ? "iteration" : "iterations"}; execution continues after it.`,
        label: "Exit loop",
        tone: "rose",
        route: ["Condition", "Next statement"],
      };
    case "console":
      return {
        title: `Send ${event.values.map(f).join(", ") || "an empty line"} to the console.`,
        detail:
          "console.log displays these values as output. Their original variables stay in memory.",
        label: "Console output",
        tone: "green",
        route: ["Values", "Console"],
      };
    case "function-declare":
      return {
        title: `Make ${event.name} available.`,
        detail:
          "The function declaration is registered when this context is created. Its body runs only when it is called.",
        label: "Register function",
        tone: "violet",
        route: ["Code", "Memory"],
      };
    case "function-call":
      return {
        title: `Call ${event.name}(${event.args.map(f).join(", ")}).`,
        detail:
          "Push a new frame onto the call stack. The caller waits while this function executes.",
        label: "Call function",
        tone: "violet",
        route: ["Caller", "Call stack"],
      };
    case "function-enter":
      return {
        title: `Create the ${event.name}() context.`,
        detail: event.params.length
          ? `Copy the arguments into local parameters: ${event.params.map((p) => `${p.name} = ${f(p.value)}`).join(", ")}.`
          : "This function gets its own execution context for local variables.",
        label: "Pass arguments",
        tone: "blue",
        route: ["Arguments", "Parameters"],
      };
    case "return":
      return {
        title: `Return ${f(event.value)} to the caller.`,
        detail: `The value leaves ${event.functionName}(). Execution will resume where this function was called.`,
        label: "Return value",
        tone: "amber",
        route: ["Function", "Caller"],
      };
    case "function-exit":
      return {
        title: `${event.name}() is finished.`,
        detail:
          "Pop its frame off the call stack and remove its local context. The returned value is ready for the caller.",
        label: "Pop stack frame",
        tone: "violet",
        route: ["Call stack", "Caller"],
      };
    case "scope-exit":
      return {
        title: "Leave the block.",
        detail: "Local bindings leave memory because their block has finished.",
        label: "Leave scope",
        tone: "violet",
        route: ["Block", "Parent context"],
      };
    case "complete":
      return {
        title: "That’s the whole story.",
        detail:
          "Execution is complete. Explore earlier steps, edit the code, or choose another example.",
        label: "Execution complete",
        tone: "green",
        route: ["Code", "Complete"],
      };
  }
}
