import {
  entryLabel,
  isCollection,
  isFunctionValue,
  isReference,
  formatValue as f,
  type ExecutionEvent,
  type Value,
} from "./events";
import { attributeValue } from "./domValue";
/** Code inside the words: `name`, `0 + 1`. The Rich component sets it in
    the code face; plain() takes the marks out for a title attribute. */
const c = (code: string) => `\`${code}\``;
/** A value in React's words: a box by what it holds, when the step knows. */
const shown = (event: { value: Value; preview?: string }) =>
  event.preview ?? f(event.value);
export const plain = (text: string) => text.replace(/`/g, "");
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
        "Press Step to execute one small action. Watch where each value goes, and use Back to look again.",
      label: "Ready to explore",
      tone: "violet",
      route: ["Code", "Memory", "Output"],
    };
  switch (event.type) {
    case "input-request":
      return {
        title:
          event.kind === "confirm"
            ? "Ask a yes-or-no question."
            : event.kind === "alert"
              ? "Show a message and wait."
              : "Ask for an input.",
        detail:
          event.message ||
          (event.kind === "confirm"
            ? "The program waits for OK or Cancel."
            : event.kind === "alert"
              ? "The program waits until the message is closed."
              : "The program is waiting for a response. Enter text, or cancel to return null."),
        label: "Request input",
        tone: "blue",
        route: ["Code", "Program input"],
      };
    case "input-response":
      return {
        title:
          event.kind === "alert"
            ? "The message is closed."
            : event.value === null
              ? "Input cancelled → `null`."
              : `Receive \`${f(event.value)}\`.`,
        detail:
          event.kind === "confirm"
            ? "`confirm` returns `true` for OK and `false` for Cancel."
            : event.kind === "alert"
              ? "`alert` returns `undefined`: it only waits until you press OK."
              : "`prompt` returns text, even when you type digits. `Number(...)` can convert that text into a number.",
        label: "Receive input",
        tone: "blue",
        route: ["Program input", "Value"],
      };
    case "interpolate":
      return {
        title: "Build the template string.",
        detail:
          "Evaluate each `${…}` expression, turn its result into text, and insert it between the fixed parts.",
        label: "Build string",
        tone: "blue",
        route: ["Values", "Insert into text", "String"],
      };
    case "declare":
      return {
        title: `Give \`${event.name}\` a place in memory.`,
        detail: event.hoisted
          ? `\`var\` is hoisted: \`${event.name}\` exists from the start of its function, holding \`undefined\`, long before its own line runs.`
          : isFunctionValue(event.value)
            ? `A function is a value too. \`${event.name}\` now holds \`${f(event.value)}\`, and the function remembers the scope it was created in.`
            : `${event.kind === "const" ? "Create a constant" : "Create a variable"} named \`${event.name}\` and store \`${f(event.value)}\` in it.`,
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
        title: `Read \`${event.name}\` from memory.`,
        detail: `Its current value is \`${f(event.value)}\`. JavaScript copies this value to use it; the variable stays in memory.`,
        label: "Read value",
        tone: "blue",
        route: ["Memory", "Expression"],
      };
    case "assign":
      return {
        title: `Update \`${event.name}\`: \`${f(event.previousValue)}\` → \`${f(event.value)}\`.`,
        detail: `Store the new value in the same variable. \`${event.name}\` now holds \`${f(event.value)}\`.`,
        label: "Update value",
        tone: "amber",
        route: ["Expression", "Memory"],
      };
    case "evaluate":
      return {
        title: `\`${event.resolved}\` → \`${f(event.value)}\``,
        detail:
          "Bring the values together and apply the operator. The result can now be used by the next action.",
        label: "Evaluate expression",
        tone: "blue",
        route: ["Values", "Expression", "Result"],
      };
    case "condition":
      return {
        title: `\`${event.resolved}\` → \`${event.result}\``,
        detail: event.result
          ? `The condition is true. ${event.switchCase ? "This case matches: execution enters the switch here." : event.ternary ? "The expression becomes the value before the colon." : event.loopId ? "The loop can run another iteration." : "Execution will follow the if branch."}`
          : `The condition is false. ${event.switchCase ? "Not this case. The switch tries the next one." : event.ternary ? "The expression becomes the value after the colon." : event.loopId ? "Execution will leave the loop." : "Execution will skip the if branch."}`,
        label: "Check condition",
        tone: event.result ? "green" : "rose",
        route: ["Memory", "Condition", String(event.result)],
      };
    case "branch":
      return {
        title:
          event.branch === "skip"
            ? "Skip the block."
            : `Enter the \`${event.branch === "then" ? "if" : "else"}\` branch.`,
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
          event.loopKind === "do-while" && event.iteration === 1
            ? "A do…while loop runs its body once before it checks anything."
            : event.loopKind === "for-of"
              ? "The next entry is in the loop variable. Execute the statements inside the loop, in order."
              : event.loopKind === "for-in"
                ? "The next key is in the loop variable: the name of an entry, not its value. Execute the statements inside the loop, in order."
                : "The condition passed. Execute the statements inside the loop, in order.",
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
      return event.loopKind === "do-while"
        ? {
            title: "Back to the top of the body.",
            detail:
              "The condition is true, so follow the execution arrow back up and run the body again.",
            label: "Loop back",
            tone: "violet",
            route: ["Condition", "Body"],
          }
        : {
            title: "Back to the condition.",
            detail:
              "Follow the execution arrow back up. JavaScript checks the condition again with the current values.",
            label: "Loop back",
            tone: "violet",
            route: [event.loopKind === "for" ? "Update" : "Body", "Condition"],
          };
    case "loop-break":
      return {
        title: "`break`: stop the loop now.",
        detail:
          "The rest of the body is skipped and the condition is not checked again.",
        label: "Break",
        tone: "rose",
        route: ["Body", "After the loop"],
      };
    case "loop-continue":
      return {
        title: "`continue`: skip to the next iteration.",
        detail:
          event.loopKind === "for"
            ? "The rest of the body is skipped. The update still runs before the condition is checked."
            : "The rest of the body is skipped. The condition decides whether another iteration runs.",
        label: "Continue",
        tone: "amber",
        route: ["Body", event.loopKind === "for" ? "Update" : "Condition"],
      };
    case "loop-exit": {
      const count = `${event.iteration} ${event.iteration === 1 ? "iteration" : "iterations"}`;
      return event.reason === "break"
        ? {
            title: "Leave the loop.",
            detail: `\`break\` ended the loop during iteration ${event.iteration}; execution continues after it.`,
            label: "Exit loop",
            tone: "rose",
            route: ["break", "Next statement"],
          }
        : {
            title: "Leave the loop.",
            detail: `${event.loopKind === "for-of" ? "There are no more entries." : event.loopKind === "for-in" ? "There are no more keys." : "The condition is false."} The loop completed ${count}; execution continues after it.`,
            label: "Exit loop",
            tone: "rose",
            route: ["Condition", "Next statement"],
          };
    }
    case "heap-allocate":
      if (event.builtin === "props")
        return {
          title: `Create the \`props\` object in the heap: \`${event.objectId}\`.`,
          detail:
            "React gathers every prop the component gets into one object, and hands it to the function as its first argument.",
          label: "Create object",
          tone: "violet",
          route: ["Code", "Heap"],
        };
      return {
        title: `Create ${
          event.className
            ? `${/^[aeiou]/i.test(event.className) ? "an" : "a"} \`${event.className}\``
            : event.objectType === "array"
              ? "an array"
              : "an object"
        } in the heap: \`${event.objectId}\`.`,
        detail:
          event.objectType === "map"
            ? "A Map keeps entries by key. Finding one by its key takes one step, however many there are."
            : event.objectType === "set"
              ? "A Set keeps each value once. Asking whether one is there takes one step."
              : event.builtin === "dom"
                ? "It stands for a node on the page, so the program can reach the real node: through the event's target, or a ref."
                : event.className
                  ? `A box of its own, shaped by \`${event.className}\`. The methods are not in it: they live with the class, and every box of that class shares them.`
                  : "Arrays and objects do not fit in a variable. They live in the heap, and what gets passed around is a reference: the way to reach that box.",
        label: "Create object",
        tone: "violet",
        route: ["Code", "Heap"],
      };
    case "property-read": {
      const name = entryLabel(event.objectId, event.key, event.collection);
      if (event.pair && event.part === "key")
        return {
          title: `Take the key of ${c(name)}: ${c(f(event.value))}.`,
          detail:
            "JavaScript hands the loop a new [key, value] pair each turn; it is not drawn: the name takes the key straight from the row.",
          label: "Read key",
          tone: "blue",
          route: ["Heap", "Expression"],
        };
      if (event.compared)
        return {
          title: `Compare ${c(name)} (${c(f(event.value))}) with ${c(f(event.compared.with))}: ${event.compared.equal ? "equal" : "not equal"}.`,
          detail:
            "An array has no index of its values: to find one, it looks at the entries one by one, in order, until one is equal.",
          label: "Compare",
          tone: "blue",
          route: ["Heap", "Expression"],
        };
      return {
        title: `Read \`${name}\`: \`${f(event.value)}\`.`,
        detail: event.pair
          ? "JavaScript hands the loop a new [key, value] pair each turn; it is not drawn: the name takes it straight from the row."
          : event.propertyOf && event.key !== "size"
            ? `Entries of a ${event.propertyOf === "map" ? "Map" : "Set"} are not properties, so reading one this way gives \`undefined\`. Ask it instead: ${event.propertyOf === "map" ? "`m.get(key)`" : "`s.has(value)`"}.`
            : event.value === undefined
              ? "That entry does not exist, so the result is `undefined`. Nothing is created by reading."
              : "Follow the reference to the box, then take a copy of that entry.",
        label: "Read property",
        tone: "blue",
        route: ["Heap", "Expression"],
      };
    }
    case "property-write":
      return {
        title:
          event.collection === "set"
            ? `Add \`${f(event.value)}\` to \`${event.objectId}\`.`
            : `Set \`${entryLabel(event.objectId, event.key, event.collection)}\` to \`${f(event.value)}\`.`,
        detail:
          "The box itself changes. Every variable that holds a reference to it sees the new value, because they all point at the same box.",
        label: "Write property",
        tone: "amber",
        route: ["Value", "Heap"],
      };
    case "lookup": {
      const what = f(event.entryKey);
      const box = c(event.objectId);
      if (event.found)
        return {
          title:
            event.method === "add"
              ? `${what} is already in ${box}: nothing is added.`
              : `Look up ${what} in ${box}: found, ${c(f(event.value))}.`,
          detail:
            "A Map or a Set goes straight to the entry with that key. It does not walk the others, however many there are.",
          label: "Look up",
          tone: "blue",
          route: ["Heap", "Expression"],
        };
      return {
        title: `Look up ${what} in ${box}: no entry with the key ${what}.`,
        detail: `Finding out that a key is missing also takes one step, without walking the entries. The answer is ${c(f(event.value))}.`,
        label: "Look up",
        tone: "blue",
        route: ["Heap", "Expression"],
      };
    }
    case "property-delete":
      return {
        title: `Remove \`${entryLabel(event.objectId, event.key, isCollection(event.objectType) ? event.objectType : undefined)}\`.`,
        detail:
          event.objectType === "array"
            ? "The entry is gone and the array is one shorter. Whoever holds a reference to this box sees it shrink."
            : isCollection(event.objectType)
              ? `The ${event.objectType === "map" ? "entry" : "value"} is gone, and the size is one less. Whoever holds a reference to this box sees it without it.`
              : "The property is gone from the object. Whoever holds a reference to this box sees it without it.",
        label: "Remove entry",
        tone: "rose",
        route: ["Heap", "Gone"],
      };
    case "throw":
      return {
        title: `\`throw ${f(event.value)}\`: stop right here.`,
        detail:
          "Normal execution ends at this line. JavaScript now looks for the nearest catch, leaving every block and function on the way.",
        label: "Throw",
        tone: "rose",
        route: ["This line", "Nearest catch"],
      };
    case "catch":
      return {
        title: `Caught \`${f(event.value)}\`.`,
        detail: `${event.unwound ? `${event.unwound} ${event.unwound === 1 ? "call was" : "calls were"} abandoned on the way here. ` : ""}${event.name ? `The thrown value is now in \`${event.name}\`, and ` : "E"}xecution continues inside the catch block.`,
        label: "Catch",
        tone: "amber",
        route: ["Throw", "Catch block"],
      };
    case "finally":
      return {
        title: "`finally`: this part always runs.",
        detail:
          "Whether the `try` finished, threw, or returned, the `finally` block runs before execution moves on.",
        label: "Finally",
        tone: "violet",
        route: ["Try", "Finally"],
      };
    case "switch-break":
      return {
        title: "`break`: leave the switch.",
        detail:
          "Without this `break`, execution would run on into the next case.",
        label: "Break",
        tone: "rose",
        route: ["Case", "After the switch"],
      };
    case "console":
      return {
        title:
          event.level === "error"
            ? `Report ${event.values.map((v) => c(f(v))).join(", ") || "an empty line"} as an error in the console.`
            : event.level === "warn"
              ? `Warn ${event.values.map((v) => c(f(v))).join(", ") || "with an empty line"} in the console.`
              : `Send ${event.values.map((v) => c(f(v))).join(", ") || "an empty line"} to the console.`,
        detail:
          event.level === "error" || event.level === "warn"
            ? `\`console.${event.level}\` prints like \`console.log\`, marked as ${event.level === "error" ? "an error" : "a warning"}. It does not stop anything: the program carries on.`
            : "`console.log` displays these values as output. Their original variables stay in memory.",
        label: "Console output",
        tone: "green",
        route: ["Values", "Console"],
      };
    case "function-declare":
      return {
        title: `Make \`${event.name}\` available.`,
        detail:
          "The function declaration is registered when this context is created. Its body runs only when it is called.",
        label: "Register function",
        tone: "violet",
        route: ["Code", "Memory"],
      };
    case "function-call":
      return {
        title: `Call \`${event.name}(${event.args.map((v) => f(v)).join(", ")})\`.`,
        detail:
          "Push a new frame onto the call stack. The caller waits while this function executes.",
        label: "Call function",
        tone: "violet",
        route: ["Caller", "Call stack"],
      };
    case "function-enter":
      return {
        title: `Create the \`${event.name}()\` context.`,
        detail: event.params.length
          ? `Copy the arguments into local parameters: ${event.params.map((p) => c(`${p.name} = ${f(p.value)}`)).join(", ")}.`
          : "This function gets its own execution context for local variables.",
        label: "Pass arguments",
        tone: "blue",
        route: ["Arguments", "Parameters"],
      };
    case "return":
      return {
        title: `Return \`${f(event.value)}\` to the caller.`,
        detail: `The value leaves \`${event.functionName}()\`. Execution will resume where this function was called.`,
        label: "Return value",
        tone: "amber",
        route: ["Function", "Caller"],
      };
    case "function-exit":
      return {
        title: `\`${event.name}()\` is finished.`,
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
    case "error":
      return {
        title: "The program stops here, with an error.",
        detail: `${event.message} JavaScript gives up on this line, so nothing after it runs. The steps before it show how the program got here.`,
        label: "Program error",
        tone: "rose",
        route: [`Line ${event.line}`, "Stop"],
      };
    case "queued":
      return {
        title:
          event.queue === "timer"
            ? `Set a timer for ${event.due} ms: \`${event.label}\`.`
            : `Line up \`${event.label}\` as a microtask.`,
        detail:
          event.queue === "timer"
            ? "`setTimeout` does not wait here and now: it leaves the function for later, and the program carries on to the next line."
            : "A settled promise does not call its function at once. It joins the microtask queue, which runs as soon as the program's own code is finished, and before any timer.",
        label: event.queue === "timer" ? "Set timer" : "Queue microtask",
        tone: "violet",
        route: ["Code", event.queue === "timer" ? "Timers" : "Microtasks"],
      };
    case "dequeued":
      return {
        title:
          event.queue === "timer"
            ? `${event.moved ? `The clock moves to ${event.at} ms. ` : ""}Run the timer: \`${event.label}\`.`
            : `Run the next microtask: \`${event.label}\`.`,
        detail:
          event.queue === "timer"
            ? "Nothing is running and no microtask is waiting, so the earliest timer is due. Its function is called like any other."
            : "The stack is empty and the microtask queue is not, so the first one in line runs. Every microtask runs before any timer.",
        label: event.queue === "timer" ? "Run timer" : "Run microtask",
        tone: event.queue === "timer" ? "amber" : "blue",
        route: [
          event.queue === "timer" ? "Timers" : "Microtasks",
          "Call stack",
        ],
      };
    case "hook-state":
      if (event.hook === "memo" || event.hook === "callback") {
        const memo = event.hook === "memo";
        const hook = `\`${memo ? "useMemo" : "useCallback"}\`, hook ${event.index + 1}`;
        const why = event.first
          ? "first render"
          : event.everyRender
            ? "no dependency list, so every render"
            : "a dependency changed";
        return {
          title: event.kept
            ? memo
              ? `${hook}: the dependencies are the same, so it keeps \`${shown(event)}\`.`
              : `${hook}: the dependencies are the same, so it hands back the same function.`
            : memo
              ? event.first
                ? `${hook}: ${why}, so it works the value out: \`${shown(event)}\`.`
                : `${hook}: ${why}, so it works it out again: \`${shown(event)}\`.`
              : `${hook}: ${why}, so it keeps ${event.first ? "this" : "the new"} function.`,
          detail: memo
            ? "Only when a dependency changed (by `Object.is`) does React call the function again. Otherwise it hands back the value it kept."
            : "Each render writes a new function. `useCallback` hands back the one it kept while the dependencies stay the same, so a memo child sees the same prop.",
          label: memo ? "Read memo" : "Read callback",
          tone: "blue",
          route: ["React", "Component"],
        };
      }
      if (event.hook === "reducer")
        return {
          title: event.first
            ? `\`useReducer\`, hook ${event.index + 1}: first render, so it starts at \`${shown(event)}\`.`
            : `\`useReducer\`, hook ${event.index + 1}: after the actions sent, it is \`${shown(event)}\`.`,
          detail: event.first
            ? "React keeps the state outside the function, and gives back a `dispatch` that stays the same function on every render."
            : "Each action dispatched since the last render went through the reducer, in order: that is where this value comes from.",
          label: "Read state",
          tone: "blue",
          route: ["React", "Component"],
        };
      if (event.hook === "ref")
        return {
          title: event.first
            ? `\`useRef\`, hook ${event.index + 1}: first render, so React makes a box, \`${shown(event)}\`.`
            : `\`useRef\`, hook ${event.index + 1}: the same box as before, \`${shown(event)}\`.`,
          detail: event.first
            ? "The box `{ current }` outlives the render, like state, but changing it asks for no render: the page shows it when something else renders."
            : "React hands back the very same box on every render. `current` holds whatever was last put in it.",
          label: "Read ref",
          tone: "blue",
          route: ["React", "Component"],
        };
      return {
        title: event.first
          ? `\`useState\`, hook ${event.index + 1}: first render, so it starts at \`${shown(event)}\`.`
          : `\`useState\`, hook ${event.index + 1}: this render, it is \`${shown(event)}\`.`,
        detail: event.first
          ? "React keeps this value for the component, outside the function. The argument is only used this first time."
          : "The function ran again from the top, but the state did not start over: React hands back what it kept, by the order of the `useState` calls.",
        label: "Read state",
        tone: "blue",
        route: ["React", "Component"],
      };
    case "state-queue":
      if (event.dispatch)
        return {
          title: `Dispatch \`${shown(event)}\` to \`${event.name}\`'s reducer.`,
          detail:
            "`dispatch` only sends the action. On the next render React hands it to the reducer, with the state so far, and the reducer works out what comes next.",
          label: "Dispatch",
          tone: "amber",
          route: ["Handler", "React"],
        };
      const fix = event.updater
        ? ` A function reads the newest value: ${c(event.updater)}.`
        : "";
      const old = event.stale;
      const made = old
        ? `This function was made by a render where \`${old.name}\` was \`${f(old.was)}\`; the latest has \`${f(old.now)}\`.`
        : "";
      if (event.same && old)
        return {
          title: `\`${old.name}\` here is \`${f(old.was)}\`, from an earlier render: no new render.`,
          detail: `${made} So it asks for \`${shown(event)}\`, the value \`${event.name}\` already has.${fix}`,
          label: "Same state",
          tone: "amber",
          route: ["Handler", "React"],
        };
      if (event.same) {
        const box = SAME_BOX[event.sameBox ?? "object"];
        return {
          title: `\`${event.name}\` already has this same value: no new render.`,
          detail: isReference(event.value)
            ? `${box.what} changed in place is still the same box, and \`Object.is\` sees nothing new. Make a new one instead: ${box.fix}.`
            : "`Object.is` finds the same value as before, so nothing renders.",
          label: "Same state",
          tone: "amber",
          route: ["Handler", "React"],
        };
      }
      if (isFunctionValue(event.value))
        return {
          title: `Ask React for a new render of \`${event.name}\`, with an updater function.`,
          detail:
            "React keeps the function in the queue and calls it during the next render, with the newest value. This render's value stays what it is.",
          label: "Queue state",
          tone: "amber",
          route: ["Handler", "React"],
        };
      if (event.repeat)
        return {
          title: `Ask React for a new render of \`${event.name}\`, with \`${shown(event)}\` again.`,
          detail: `Both calls read \`${event.repeat.name}\` from this render, where it stays \`${f(event.repeat.value)}\`, so both ask for \`${shown(event)}\` and the second adds nothing.${fix}`,
          label: "Queue state",
          tone: "amber",
          route: ["Handler", "React"],
        };
      return {
        title: old
          ? `Ask React for a new render of \`${event.name}\`, with \`${shown(event)}\`, worked out from an old \`${old.name}\`.`
          : `Ask React for a new render of \`${event.name}\`, with \`${shown(event)}\`.`,
        detail: old
          ? `${made}${fix}`
          : event.carried
            ? `The page shows \`${event.carried.shown}\`, but the old box already holds \`${event.carried.holds}\`: the change in place happened, it just never rendered. The copy starts from it, so the page jumps.`
            : "Setting state does not change the variable: this render keeps its value. React renders the component again once this handler is done.",
        label: "Queue state",
        tone: "amber",
        route: ["Handler", "React"],
      };
    case "interaction":
      return {
        title:
          event.kind === "input"
            ? event.checked === undefined
              ? `You typed \`${JSON.stringify(event.typed ?? "")}\`: run its \`onChange\`.`
              : `You ${event.checked ? "checked" : "unchecked"} the checkbox: run its \`onChange\`.`
            : event.kind === "submit"
              ? "You sent the form: run its `onSubmit`."
              : `You clicked \`<${event.tag}>\`: run its \`onClick\`.`,
        detail:
          "The page called back into the program. The function that runs is the one the last render put there, and it still sees that render's values.",
        label:
          event.kind === "input"
            ? "Change input"
            : event.kind === "submit"
              ? "Submit"
              : "Click",
        tone: "rose",
        route: ["Browser", "Code"],
      };
    case "submit-reload":
      return {
        title: "A browser would now reload the page.",
        detail:
          "Sending a form reloads the page unless `onSubmit` calls `e.preventDefault()`. Everything React kept, every piece of state, would start over. The visualizer keeps the page so you can see what happened.",
        label: "Page reload",
        tone: "rose",
        route: ["Form", "Browser"],
      };
    case "wait-interaction":
      return {
        title: "Nothing left to do. The page waits for you.",
        detail:
          "Click or type in the Browser card. What you do is recorded, so Back and Replay will repeat it.",
        label: "Your turn",
        tone: "green",
        route: ["Browser", "You"],
      };
    case "effect-run":
      return {
        title: `Run ${effectName(event)}, now that the page is up to date.`,
        detail:
          event.reason === "mount"
            ? "An effect never runs during the render. After the component's first commit, React runs each of its effects once."
            : event.reason === "every-render"
              ? "This effect has no dependency list, so React runs it after every render, whatever changed."
              : event.changed
                ? `React compared its dependencies with the last render's: \`${event.changed.code}\` went from \`${f(event.changed.before)}\` to \`${f(event.changed.after)}\`, so the effect runs again.`
                : "One of its dependencies changed since the last render, so the effect runs again.",
        label: "Run effect",
        tone: "violet",
        route: ["React", "Effect"],
      };
    case "effect-cleanup": {
      const [old] = event.stale ?? [];
      if (old)
        return {
          title: `Clean up ${effectName(event)}, made when \`${old.name}\` was \`${f(old.was)}\`.`,
          detail: `Each render has its own \`${old.name}\`. This cleanup belongs to the render where it was \`${f(old.was)}\`, so it reads that, though the latest render has \`${f(old.now)}\`: it undoes what that render's effect did.`,
          label: "Clean up effect",
          tone: "rose",
          route: ["React", "Cleanup"],
        };
      return {
        title: `Clean up ${effectName(event)}.`,
        detail:
          "What the effect returned last time runs now: before the effect runs again, or because the component is leaving the page.",
        label: "Clean up effect",
        tone: "rose",
        route: ["React", "Cleanup"],
      };
    }
    case "dom-move":
      return {
        title: `Commit: move \`<${event.tag}>\` to position ${event.to + 1}.`,
        detail:
          "Its `key` says it is the same item as before, so React keeps the node, with everything inside it, and only changes where it sits.",
        label: "Move node",
        tone: "green",
        route: ["Components", "Browser"],
      };
    case "dom-text":
      return {
        title: `Commit: the text \`${JSON.stringify(event.previous)}\` becomes \`${JSON.stringify(event.text)}\`.`,
        detail:
          "React compared the new description with the last one and changes only the nodes that differ. This text is one of them.",
        label: "Update text",
        tone: "green",
        route: ["Components", "Browser"],
      };
    case "dom-attribute":
      return {
        title: `Commit: set \`${event.name}\` to \`${shownAttribute(event.name, event.value)}\`.`,
        detail:
          "The node stays; only this attribute differs from the last render.",
        label: "Update attribute",
        tone: "green",
        route: ["Components", "Browser"],
      };
    case "dom-focus":
      return event.blur
        ? {
            title: `The \`<${event.tag}>\` lets go of the focus.`,
            detail:
              "`blur()` is a method of the node itself, reached through the ref. React has no say in it: the page changes at once.",
            label: "Blur",
            tone: "green",
            route: ["Ref", "Browser"],
          }
        : {
            title: `Focus the \`<${event.tag}>\`: the cursor goes there.`,
            detail:
              "`ref.current` is the node on the page, not a copy. `focus()` is its own method, so the page changes at once, with no render.",
            label: "Focus",
            tone: "green",
            route: ["Ref", "Browser"],
          };
    case "dom-remove":
      return {
        title: `Commit: remove \`<${event.tag}>\` from the browser.`,
        detail:
          "The new description has nothing in this place, so the node leaves the page.",
        label: "Remove node",
        tone: "rose",
        route: ["Browser", "Gone"],
      };
    case "render": {
      const { cause, name } = event;
      const parentSaid = (parent: string) =>
        parent === "render()"
          ? "`render()` was called again"
          : `its parent \`${parent}\` rendered`;
      const names = (list: string[]) =>
        list.length === 1
          ? list[0]
          : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;
      let title: string;
      let detail: string;
      if (cause.kind === "state") {
        const [one] = cause.asked;
        const who =
          cause.asked.length === 1
            ? `\`${one.call}\` asked for it (line ${one.line})`
            : `${names(
                [...new Set(cause.asked.map((a) => a.name))].map((name) => {
                  const calls = cause.asked.filter(
                    (a) => a.name === name,
                  ).length;
                  return calls > 1 ? `${calls} calls to \`${name}\`` : c(name);
                }),
              )} asked for it`;
        title = `Render \`${name}\` again: ${who}${cause.parent ? `, and ${parentSaid(cause.parent)}` : ""}.`;
        detail =
          "Setting state asked for this render. The function runs again from the top, and each hook hands back what React kept, with the request applied.";
      } else if (cause.kind === "parent" && cause.changed.length) {
        const [one] = cause.changed;
        const what =
          cause.changed.length === 1 && one.name !== "children"
            ? `\`${one.name}\` changed (\`${one.before}\` → \`${one.after}\`)`
            : `${names(cause.changed.map((p) => c(p.name)))} changed`;
        title = `Render \`${name}\` again: ${parentSaid(cause.parent)}, and ${what}.`;
        detail =
          event.placeKey !== undefined
            ? `Its key, \`${event.placeKey}\`, is its place in the list. React keeps the \`${name}\` at that place, with its state, and hands it the new props: the state stayed with the place, not with the item. A key from the data, such as an id, keeps each state with its item.`
            : "When a component renders, React renders every component in what it returned. This time a prop is different, so there is something new to show.";
      } else if (cause.kind === "parent" || cause.kind === "memo-skip") {
        title = `Render \`${name}\` again: ${parentSaid(cause.parent)}. Its props are the same as before.`;
        detail = `A child renders when its parent does, even with the same props. \`React.memo(${name})\` would skip this render.`;
      } else {
        title = `Render \`${name}\`: call it like any function.`;
        detail =
          "React calls it with its props and keeps what it returns: a description of the page. Nothing is on the page yet.";
      }
      return {
        title,
        detail,
        label: "Render component",
        tone: "violet",
        route: ["React", name],
      };
    }
    case "render-bailout":
      return event.early
        ? {
            title: `\`${event.name}\` does not render: the update gives back the same state.`,
            detail:
              "React worked the update out right away and compared the result with the current state, with `Object.is`. Nothing changed, so there is nothing to render.",
            label: "Skip render",
            tone: "green",
            route: ["React", event.name],
          }
        : {
            title: `\`${event.name}\` keeps its last output: its state is the same as before.`,
            detail:
              "The updates asked for ended where they started. React ran the component, saw every state unchanged, and stops here: no child renders, and the page stays as it is.",
            label: "Skip children",
            tone: "green",
            route: ["React", event.name],
          };
    case "batch": {
      const who = [...new Set(event.components.map((c) => `\`${c.name}\``))];
      const list =
        who.length === 1
          ? who[0]
          : `${who.slice(0, -1).join(", ")} and ${who.at(-1)}`;
      if (event.updates <= 1)
        return {
          title: `The code that asked for an update is over. Now ${list} renders.`,
          detail:
            "A setter never renders on the spot. It leaves the update in its hook's slot, and React renders once the code that called it is over.",
          label: "Take the update",
          tone: "blue",
          route: ["React", ...who.map((w) => w.slice(1, -1))],
        };
      return {
        title:
          who.length === 1
            ? `${event.updates} updates waited together. ${list} renders once, not ${event.updates} times.`
            : `${event.updates} updates waited together. ${list} render in one pass, and the page changes once.`,
        detail:
          "Updates asked for while code runs wait until it ends. React then takes them all at once and renders a single time for them: that is batching.",
        label: "Batch updates",
        tone: "blue",
        route: ["React", ...who.map((w) => w.slice(1, -1))],
      };
    }
    case "compare": {
      const count = event.nodes.length + event.removed.length;
      return {
        title: event.first
          ? "Compare: nothing is on the page yet, so all of it is new."
          : count === 0
            ? "Compare: nothing differs from the last render, so the page stays as it is."
            : `Compare: ${count === 1 ? "one node differs" : `${count} nodes differ`} from the last render. Only ${count === 1 ? "it changes" : "they change"}.`,
        detail: event.first
          ? "React compares what the components returned with what the page shows. The first time there is nothing to compare with, so every node is created."
          : "React compares the new description with the last one, element by element, to find what changed. The commit touches only that; everything else on the page stays.",
        label: "Compare",
        tone: "blue",
        route: ["React", "Browser"],
      };
    }
    case "render-skip":
      return {
        title: `\`${event.name}\` does not render: memo found the same props.`,
        detail: `Every prop is the same as last render (by \`Object.is\`), so React keeps what \`${event.name}\` returned last time, without calling it.`,
        label: "Skip render",
        tone: "green",
        route: ["React", event.name],
      };
    case "element":
      return {
        title: `\`<${event.tag}>\` becomes an element.`,
        detail:
          "JSX is an expression, not HTML: its value describes a tag or component, its props and its children. The page has not changed.",
        label: "Create element",
        tone: "blue",
        route: ["JSX", "Element"],
      };
    case "dom-create":
      return {
        title: `Commit: create \`<${event.tag}>\` in the browser${event.text ? `, saying \`${JSON.stringify(event.text)}\`` : ""}.`,
        detail:
          "Every component has rendered, so React knows the whole description. Now it makes the page match it, one node at a time.",
        label: "Create node",
        tone: "green",
        route: ["Components", "Browser"],
      };
    case "await":
      return {
        title: `\`${event.name}()\` waits here, for \`${f(event.value)}\`.`,
        detail:
          "The function steps aside and the stack is free again: whatever the program was doing carries on. When what it waits for is settled, a microtask brings this function back, right here.",
        label: "Wait",
        tone: "blue",
        route: ["Call stack", "Microtasks"],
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

/** How to make a new box instead of changing the old one in place. */
const SAME_BOX = {
  array: { what: "An array", fix: "`[...items, next]`" },
  object: { what: "An object", fix: "`{ ...item, key: value }`" },
  map: { what: "A Map", fix: "`new Map(old)`, then change the copy" },
  set: { what: "A Set", fix: "`new Set(old)`, then change the copy" },
};
/** An effect by its place among its component's effects: hooks are not counted. */
function effectName(event: { name: string; ordinal: number; count: number }) {
  return event.count === 1
    ? `\`${event.name}\`'s effect`
    : `effect ${event.ordinal} of ${event.count} in \`${event.name}\``;
}
/** `true`, not `"true"`: checked and disabled are booleans. */
function shownAttribute(name: string, value: string) {
  const shown = attributeValue(name, value);
  return typeof shown === "boolean" ? String(shown) : JSON.stringify(shown);
}
