UUID := date-todo@shakib.github.io
DIST_DIR := dist
BUNDLE := $(DIST_DIR)/$(UUID).shell-extension.zip

.PHONY: all test schemas pack install uninstall enable disable prefs clean

all: test pack

test:
	gjs -m tests/test_logic.js
	@if command -v node >/dev/null 2>&1; then \
		node --check extension.js prefs.js src/*.js tests/*.js; \
		echo "Syntax check passed!"; \
	fi

schemas:
	glib-compile-schemas schemas

pack: schemas
	mkdir -p $(DIST_DIR)
	gnome-extensions pack . \
		--force \
		--out-dir=$(DIST_DIR) \
		--extra-source=src \
		--schema=schemas/org.gnome.shell.extensions.date-todo.gschema.xml

install: pack
	gnome-extensions install --force $(BUNDLE)
	gnome-extensions enable $(UUID) || true

uninstall:
	-gnome-extensions disable $(UUID)
	-gnome-extensions uninstall $(UUID)

enable:
	gnome-extensions enable $(UUID)

disable:
	gnome-extensions disable $(UUID)

prefs:
	gnome-extensions prefs $(UUID)

clean:
	rm -rf $(DIST_DIR) schemas/gschemas.compiled
