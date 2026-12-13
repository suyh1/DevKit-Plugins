import { localFileTimestamp } from 'devkit:v1/timestamp';

export default function DemoPanel({ active }: { active: boolean }) {
  return active ? <section title={localFileTimestamp()}>Hello, DevKit!</section> : null;
}
