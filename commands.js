// Everything the control page can ask for and the 3D room can do.
//
// The database holds only the names of an item and of a command ("fan" and "slow"), never
// code. What a name does is fixed here and in viewer.html. The rules (database.rules.json)
// accept exactly these names, so a new command goes into both files.
//
//   item: { title, first, commands: { name: [text on the button, function in viewer.html] } }
//   first: what a room does as long as nobody has sent a command for this item
export const ITEMS = {
    view: {
        title: 'View',
        first: 'start',
        commands: {
            start: ['Start view', 'switchToSettingView'],
            front: ['Front', 'switchToFrontView'],
            back: ['Back', 'switchToBackView'],
            left: ['Left side', 'switchToSideViewL'],
            right: ['Right side', 'switchToSideViewR'],
            top: ['Top', 'switchToTopView'],
        },
    },
    curtain1: {
        title: 'Curtain 1',
        first: 'close',
        commands: { open: ['Open', 'openCurtain1'], close: ['Close', 'closeCurtain1'] },
    },
    curtain2: {
        title: 'Curtain 2',
        first: 'close',
        commands: { open: ['Open', 'openCurtain2'], close: ['Close', 'closeCurtain2'] },
    },
    curtain3: {
        title: 'Curtain 3',
        first: 'close',
        commands: { open: ['Open', 'openCurtain3'], close: ['Close', 'closeCurtain3'] },
    },
    fan: {
        title: 'Fan',
        first: 'on',
        commands: {
            on: ['On', 'fanOn'],
            slow: ['Slow', 'fanSlow'],
            fast: ['Fast', 'fanFast'],
            off: ['Off', 'fanOff'],
        },
    },
    lamp: {
        title: 'Lamp',
        first: 'off',
        commands: { on: ['On', 'lampAOn'], off: ['Off', 'lampAOff'] },
    },
    light: {
        title: 'Day and night',
        first: 'day',
        commands: { day: ['Day', 'setDayMode'], night: ['Night', 'setNightMode'] },
    },
};

// The room code stands in the address: viewer.html?room=my-code and control.html?room=my-code.
// Only pages with the same code are connected. Without a code everybody shares the room "demo".
export const DEMO_ROOM = 'demo';
export const room = (new URLSearchParams(location.search).get('room') || DEMO_ROOM).trim().toLowerCase();
export const roomWorks = /^[a-z0-9-]{4,40}$/.test(room);

// A code that nobody can guess, without letters and digits that look alike
export function newRoomCode() {
    const signs = 'abcdefghjkmnpqrstuvwxyz23456789';
    const code = Array.from(crypto.getRandomValues(new Uint8Array(10)), n => signs[n % signs.length]);
    return code.slice(0, 5).join('') + '-' + code.slice(5).join('');
}
