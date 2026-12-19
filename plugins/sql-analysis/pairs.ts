// The log level can follow the thread name, and timestamps can change between records.
export function threadKey(prefix: string) {
  return JSON.stringify(Array.from(prefix.matchAll(/\[([^\]]+)\]/g), m => m[1].trim())
    .filter(s => !/^(?:TRACE|DEBUG|INFO|WARN|ERROR|FATAL|\d{2}:\d{2}:\d{2}.*|\d{4}-\d{2}-\d{2}.*)$/i.test(s)));
}
