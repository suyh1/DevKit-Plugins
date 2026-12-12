export default function DemoPanel({ active }: { active: boolean }) {
  return active ? <section>Hello, DevKit!</section> : null;
}
