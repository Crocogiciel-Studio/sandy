import type { AgentCommand } from '../../../contracts/api';
import type { OpenSession, SessionState } from '../sessions/session-state';

export interface GuideStep {
  what: string;
  why: string;
  // As the AIDD plugins name it: "plugin:skill".
  skill: string;
  // What to type after the command, when it needs a request.
  example?: string;
}

export interface Situation {
  id: string;
  title: string;
  hint: string;
  steps: readonly GuideStep[];
  // The same result with one command per step.
  stepByStep?: readonly GuideStep[];
}

const EXAMPLE_REQUEST = 'let visitors filter the product list by price. Done when the filter stays after a page reload.';

const CLARIFY: GuideStep = {
  what: 'Clarify your idea',
  why: 'The agent asks you questions, then sums up your answers for you to approve. It writes no code.',
  skill: 'aidd-refine:01-brainstorm',
  example: 'an app to share recipes with my family',
};

const MEMORY: GuideStep = {
  what: 'Give the agent a memory of your project',
  why: 'It writes down how the project is built and its rules, so you don’t have to explain them in every session.',
  skill: 'aidd-context:02-project-memory',
};

const ACCESS: GuideStep = {
  what: 'Check what the agent can reach',
  why: 'It tests its access to the services named in that memory, such as GitHub. It changes nothing.',
  skill: 'aidd-context:13-access-check',
};

const SPEC: GuideStep = {
  what: 'Write down what you expect',
  why: 'You get a short page, called a spec, that says what must be true when the work is done.',
  skill: 'aidd-pm:04-spec',
  example: EXAMPLE_REQUEST,
};

const CHECKS: GuideStep = {
  what: 'Run the project’s checks',
  why: 'It runs the project’s own checks, such as its tests, and tells you which pass or fail. It fixes nothing.',
  skill: 'aidd-dev:03-assert',
};

const REVIEW: GuideStep = {
  what: 'Get the change reviewed',
  why: 'The agent rereads the change and lists each problem with how to fix it. It doesn’t touch the code.',
  skill: 'aidd-dev:05-review',
};

const COMMIT: GuideStep = {
  what: 'Save the change and send it online',
  why: 'A commit saves your change with a message that explains it. Adding “push” also sends it to GitHub, or wherever your code is hosted.',
  skill: 'aidd-vcs:01-commit',
  example: 'push',
};

const PULL_REQUEST: GuideStep = {
  what: 'Propose the change',
  why: 'It opens a draft pull request: a page where the change is read and discussed before it joins the project. Push first, this step doesn’t.',
  skill: 'aidd-vcs:02-pull-request',
};

const SDLC = 'aidd-orchestrator:01-sdlc';

export const SITUATIONS: readonly Situation[] = [
  {
    id: 'new-project',
    title: 'Start a new project',
    hint: 'You have an idea and an empty folder.',
    steps: [
      CLARIFY,
      {
        what: 'Choose how to build it',
        why: 'Made for online apps. It asks what you need, compares a few sets of tools, and writes your choice in a file, INSTALL.md. It writes no code.',
        skill: 'aidd-context:01-bootstrap',
        example: 'a recipe sharing app for families, with accounts and photos',
      },
      {
        what: 'Start tracking your changes',
        why: 'It sets up Git, which keeps the history of your files so you can go back. It can also put the project online if you ask.',
        skill: 'aidd-vcs:00-repo-init',
      },
      MEMORY,
      ACCESS,
      {
        what: 'Build your first feature',
        why: 'The agent takes one small feature from your request to a change ready for you to read.',
        skill: SDLC,
        example: 'set up the project described in aidd_docs/INSTALL.md, with a home page. Done when the page opens in my browser.',
      },
    ],
  },
  {
    id: 'existing-project',
    title: 'Use AIDD on an existing project',
    hint: 'The code is there, the agent doesn’t know it yet.',
    steps: [
      MEMORY,
      ACCESS,
      {
        what: 'Look around',
        why: 'It shows a map of the project, what the agent knows about it, and the commands you can use.',
        skill: 'aidd-context:11-explore',
      },
    ],
  },
  {
    id: 'feature',
    title: 'Build a feature',
    hint: 'You know what you want to add.',
    steps: [
      {
        what: 'Let the agent do the whole journey',
        why: 'It plans, builds, checks and reviews the feature, then opens a draft pull request: a page where you read the change before accepting it. To approve the main steps yourself, start your request with the word “interactive”.',
        skill: SDLC,
        example: `interactive ${EXAMPLE_REQUEST}`,
      },
    ],
    stepByStep: [
      { ...CLARIFY, example: 'let visitors filter the product list' },
      SPEC,
      {
        what: 'Plan the work',
        why: 'The agent reads your code and proposes the steps. You approve them before anything is built.',
        skill: 'aidd-dev:01-plan',
        example: 'the spec we just wrote',
      },
      {
        what: 'Build it',
        why: 'The agent follows the plan and checks each step as it goes.',
        skill: 'aidd-dev:02-implement',
        example: 'the plan we just approved',
      },
      CHECKS,
      REVIEW,
      COMMIT,
      PULL_REQUEST,
    ],
  },
  {
    id: 'vague-idea',
    title: 'Clear up a vague idea',
    hint: 'You feel something is missing, but can’t say exactly what.',
    steps: [
      { ...CLARIFY, example: 'people leave my site before they buy, I would like to help them' },
      { ...SPEC, example: 'the idea we just clarified' },
      {
        what: 'Have it built',
        why: 'The agent goes from your spec to a draft pull request: a page where you read the change before accepting it.',
        skill: SDLC,
        example: 'the spec we just wrote',
      },
    ],
  },
  {
    id: 'bug',
    title: 'Fix a bug',
    hint: 'Something doesn’t work as it should.',
    steps: [
      {
        what: 'Find the cause and fix it',
        why: 'The agent makes the bug happen, writes a test that shows it, then fixes it. It opens a ticket and a pull request for you: the page where the fix is read before it joins the project.',
        skill: 'aidd-dev:08-debug',
        example: 'reproduce and fix: the cart total stays at 0 when I add a product',
      },
      REVIEW,
    ],
  },
  {
    id: 'improve-code',
    title: 'Improve existing code',
    hint: 'It works, but it is slow, messy or hard to change.',
    steps: [
      {
        what: 'Find what to improve',
        why: 'You get a report of the problems, the most serious first. It changes no code.',
        skill: 'aidd-dev:04-audit',
        example: 'code quality of the checkout pages',
      },
      {
        what: 'Protect what works',
        why: 'It lists what no test covers and writes the tests you approve, so you know if a later change breaks something.',
        skill: 'aidd-dev:06-test',
        example: 'write the missing tests for the checkout pages',
      },
      {
        what: 'Make the improvements',
        why: 'The agent fixes what the report found. Give it the path of the report, shown at the end of the first step.',
        skill: 'aidd-dev:07-refactor',
        example: 'cleanup from aidd_docs/tasks/2026_01/2026_01_15_audit/code-quality.md',
      },
    ],
  },
  {
    id: 'ship',
    title: 'Check and ship your work',
    hint: 'The change is made, you want to deliver it.',
    steps: [
      CHECKS,
      REVIEW,
      {
        ...COMMIT,
        // Nothing before this step creates a branch, and the skill pushes the current one.
        why: 'A commit saves your change with a message that explains it. Ask for a new branch, a separate line of work, so the main version stays untouched until your change is accepted. “Push” then sends it to GitHub, or wherever your code is hosted.',
        example: 'on a new branch if I am on the main one, then push',
      },
      PULL_REQUEST,
    ],
  },
  {
    id: 'lost',
    title: 'I’m lost',
    hint: 'You don’t know where to start or what comes next.',
    steps: [
      {
        what: 'Ask for the next step',
        why: 'The agent looks at where your project stands, suggests what to do next, and waits for your answer.',
        skill: 'aidd-context:00-onboard',
      },
    ],
  },
];

export const GOOD_HABITS: readonly { title: string; hint: string }[] = [
  { title: 'Say what you want and when it is done', hint: 'The agent can then check its own work.' },
  { title: 'One request per session', hint: 'For another subject, open a new session: older messages would mislead the agent.' },
  { title: 'Read before you ship', hint: 'The agent can be wrong. Look at the change and try it yourself.' },
];

// Codex asks for a skill with "$"; Claude with "/", also shown when no session says otherwise.
export const commandFor = (agent: string | undefined, skill: string): string => `${agent === 'codex' ? '$' : '/'}${skill}`;

export interface InsertTarget {
  agent: string;
  view: OpenSession['view'];
  state: SessionState;
  // Empty when the session has not listed its commands, or cannot.
  commands: readonly AgentCommand[];
}

// `wait`: the terminal shows a request, which would take the text as its answer. `missing`: the session has no such command.
export type InsertChoice = 'insert' | 'wait' | 'copy-only' | 'missing';

export function insertChoice(command: string, target: InsertTarget | undefined): InsertChoice {
  if (!target || target.state === 'ended' || (target.agent !== 'claude' && target.agent !== 'codex')) return 'copy-only';
  if (target.commands.length > 0 && !target.commands.some(({ name }) => name === command)) return 'missing';
  return target.view === 'terminal' && target.state === 'attention' ? 'wait' : 'insert';
}
