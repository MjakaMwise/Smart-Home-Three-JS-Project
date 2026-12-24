# 3D House Control System

A 3D smart home in the browser, built with Three.js and Firebase. The computer shows the room, the phone controls it: curtains, fan, lamp, day and night, and the camera.

Open it: https://mjakamwise.github.io/Smart-Home-Three-JS-Project/ (a computer gets the 3D room, a phone gets the control page)

## 🌟 Features

- **3D room** with six camera views and smooth movements between them
- **Three curtains** that open and close
- **Ceiling fan** with three speeds
- **Lamp**, and day and night light
- **Live control**: the phone says whether a 3D room is open, and when the room has carried out a command
- **Keeps its state**: after a reload the room is as it was left
- **Own rooms**: a room code in the address separates your room from those of others

## 🚀 Quick Start

There is nothing to install or build. Start a small web server in this folder:

```bash
python3 -m http.server 8000
```

Open http://localhost:8000 on the computer. For a phone in the same Wi-Fi, use the network address of the computer instead of `localhost`, for example `http://192.168.1.20:8000`.

The pages then use the database that is set in `firebase-config.js`.

### Use a Firebase database of your own

1. Create a project in the [Firebase console](https://console.firebase.google.com) and add a Realtime Database to it.
2. Add a web app to the project, and copy its configuration into `firebase-config.js`. Both pages use this file.
3. Publish the rules (next step).

### Database rules

`database.rules.json` decides who can read and write what. In the Firebase console open **Realtime Database > Rules**, replace everything there with the content of this file, and press **Publish**. Nothing else has to be switched on.

This project and the [Nale chat](https://github.com/MjakaMwise/Nale) share one database, so both repos hold the same rules file. If you change it, change it in both and publish it again.

### Put it online

Upload the folder as it is to any web host. On GitHub: **Settings > Pages > Deploy from a branch**, branch `main`, folder `/ (root)`.

## 📱 Usage

1. Open the 3D room on a computer.
2. Open the control page on a phone and tap the buttons. The line at the top says what happened.

In the 3D room you can also use the mouse: left button and drag to rotate, right button and drag to move, wheel to zoom.

### Room codes

Without a code everybody shares the room `demo`. For a room of your own, click the box at the top left of the 3D room and press **Open my room**. The code is then in the address, and both pages need the same one:

```
viewer.html?room=my-code-1234
control.html?room=my-code-1234
```

A code has 4 to 40 letters, digits or hyphens. It is not a password: whoever knows it can control the room. Use one that is hard to guess.

## 🔧 Customization

### Add a command

The database holds only names such as `fan` and `slow`, never code. A new command needs three steps:

1. Write the function in `viewer.html` and put it on `window`, for example `window.myFunction = () => { ... };`
2. Add its name, button text and function to the list in `commands.js`.
3. Add the same name to the list of allowed commands in `database.rules.json`, and publish the rules.

### Add a 3D model

```javascript
// In viewer.html:
T.addGLBModel("your-model.glb", {
  position: [x, y, z],
  scale: 100,
  name: "myModel"
}).then(({ model, animations }) => {
  window.myModel = model;
});
```

### Functions in the 3D room

They can also be called in the browser console:

```javascript
switchToSettingView()  switchToFrontView()  switchToBackView()
switchToSideViewL()    switchToSideViewR()  switchToTopView()
openCurtain1()         closeCurtain1()      // also 2 and 3
fanOn()  fanSlow()  fanFast()  fanOff()  toggleFan()
setFanSpeed(speed)                          // turns per second
lampAOn()  lampAOff()  toggleLampA()
setDayMode()  setNightMode()  toggleDayNight()
setAmbientLight(intensity)                  // 0.0 to 1.0
setPointLightPosition(x, y, z)  setPointLightIntensity(intensity)
logCameraPosition()  listAllObjects()  clearAllObjects()
```

## 🏗️ Files

```
index.html           sends a phone to the control page and a computer to the 3D room
viewer.html          the 3D room
control.html         the control page
commands.js          the list of commands, and the room code
firebase-config.js   the Firebase project
database.rules.json  the rules of the database
*.glb                the 3D models
tests/               the tests
```

## 🧪 Tests

The tests start the Firebase emulator on your computer and never touch a real database. They need Node.js 20 or newer, Java 21 or newer, and an internet connection.

```bash
cd tests
npm install
npx playwright install chromium
npm test
```

## 🐛 Troubleshooting

- **The room is empty**: the models are about 10 MB. The box at the top left says how many are loaded, and which one failed.
- **The phone says that no 3D room is open**: open the 3D room with the same room code.
- **The page says that the room cannot be controlled**: publish the database rules, and check `firebase-config.js`.

## 🛠️ Technologies Used

Three.js (r170) with GLTFLoader and OrbitControls, three-bvh-csg for the windows in the walls, Firebase Realtime Database.

## 📄 License

This project is open source and available under the MIT License. 3D models by others keep their own license:

- `fan.glb`: ["52" Bloxwood Renaissance Ceiling fan"](https://sketchfab.com/3d-models/52-bloxwood-renaissance-ceiling-fan-57091b05c04940a381b4049cdea6e30c) by [Ceilingfans94](https://sketchfab.com/Ceilingfans94), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

## 👥 Author

**Marshall Israel (MjakaMwise)**. For questions, open an issue on GitHub.
