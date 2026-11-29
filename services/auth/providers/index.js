// Sign-in providers, in the order the sign-in screen lists them. To add one, write a file
// like google.js and list it here. Each is switched on when its settings are in the
// environment: <ID>_CLIENT_ID and <ID>_CLIENT_SECRET unless the file's `needs` says otherwise.
import chesscom from './chesscom.js'
import lichess from './lichess.js'
import google from './google.js'
import apple from './apple.js'
import microsoft from './microsoft.js'
import facebook from './facebook.js'
import github from './github.js'
import linkedin from './linkedin.js'
import x from './x.js'

export const PROVIDERS = { chesscom, lichess, google, apple, microsoft, facebook, github, linkedin, x }
