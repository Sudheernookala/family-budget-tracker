import { makeInviteLink, missingSettings, newInviteCode, parseConfig, parseInvite } from './invite';

const config = { apiKey: 'AIzaTest_-1', authDomain: 'fam.firebaseapp.com', projectId: 'fam', appId: '1:2:web:3' };

describe('invite', () => {
  it('reads the settings from the code sample Firebase shows', () => {
    const js = `import { initializeApp } from "firebase/app";
      const firebaseConfig = {
        apiKey: "AIzaTest_-1", authDomain: "fam.firebaseapp.com", projectId: "fam",
        storageBucket: "fam.appspot.com", messagingSenderId: "2", appId: "1:2:web:3"
      };`;
    expect(parseConfig(js)).toEqual(config);
    expect(parseConfig(JSON.stringify(config))).toEqual(config);
    expect(parseConfig('apiKey: "x"')).toBeNull();
    expect(missingSettings('apiKey: "x"')).toEqual(['authDomain', 'projectId', 'appId']);
  });

  it('puts the settings and code in a link and reads them back', () => {
    const code = newInviteCode();
    const link = makeInviteLink('https://a.b/c/', { config, code });
    expect(parseInvite(`Join us: ${link} see you`)).toEqual({ config, code });
    expect(parseInvite(link.slice(0, -10))).toBeNull();
    expect(parseInvite('hello')).toBeNull();
    expect(parseInvite(makeInviteLink('https://a.b/c/', { config }))).toEqual({ config });
  });
});
