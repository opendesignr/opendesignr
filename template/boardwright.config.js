/** @type {import('boardwright').BoardwrightConfig} */
export default {
  boards: [
    {
      name: "hello",
      entry: "boards/hello.jsx",
      width: 1320,
      height: 2868,
    },
  ],
  server: {
    port: 8765,
    host: "localhost",
  },
  render: {
    defaultScale: 1,
    out: "./out",
  },
};
