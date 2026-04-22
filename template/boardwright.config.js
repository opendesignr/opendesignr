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
  videos: [
    // Video compositions (Stage + scenes). Use:
    //   boardwright video add <name> --w 1920 --h 1080 --duration 8
    //   boardwright video add-scene <video> <scene> --start 0 --end 3
    //   boardwright export <video> --format mp4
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
