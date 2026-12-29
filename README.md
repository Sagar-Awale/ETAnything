# ETAnything

**Problem:** Your eyes can't see slow movement, so you can't tell how long something has left, or whether it's moving at all. This affects anyone waiting on an update bar that might be stuck, rising dough or a filling bath. One [question about telling whether a Mac update is stuck](https://apple.stackexchange.com/questions/471259/how-to-determine-if-mac-update-is-stuck-on-preparing-updates) has 20,900 views.

**Solution:** Take two photos from the same spot, a few minutes apart. Tap where the thing was, where it is now and where "done" is. How far it moved gives its speed, and the speed gives a likely finish time as a range. If nothing has moved, it says so.

**Why I chose it:** I found no tool on GitHub or the web that does this. On 18 video clips of slow things, the method was typically off by about a quarter of the time left. It hasn't been tested on a real phone.

## How to run it

Requires Node.js 20+. No dependencies to install.

```sh
# Start the local web app
npm start
```

Open `http://127.0.0.1:3000` in your browser (to use a phone on the same Wi-Fi, run `HOST=0.0.0.0 npm start` and open port 3000 at this computer's network address). Click **Load 40% & 50% sample** (or choose `samples/progress-40.jpg` and `samples/progress-50.jpg` manually), tap the leading edge in Photo 1, the leading edge in Photo 2, and the right end of the bar for "done".

```sh
# Run the tests
npm test
```
