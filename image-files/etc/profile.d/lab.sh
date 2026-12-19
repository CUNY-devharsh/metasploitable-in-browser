# Added by metasploitable-in-browser. Not part of Metasploitable 2.
# The CyberChef operations are commands: links in /usr/local/games, last in the
# search path, so a program of the system with the same name runs first.
# Type cyberchef to see how it works.
case ":$PATH:" in
    *:/usr/local/games:*) ;;
    *) PATH="$PATH:/usr/local/games" ;;
esac
export PATH
