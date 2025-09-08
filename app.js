const DB = {
  NAME: "readmapDB",
  VERSION: 1,
  COVER_STORE_NAME: "pdfCovers",
  instance: null,

  open: async function () {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB.NAME, DB.VERSION);

      request.onerror = () => reject("Error opening IndexedDB");

      request.onsuccess = (event) => {
        DB.instance = event.target.result;
        resolve(DB.instance);
      };

      request.onupgradeneeded = (event) => {
        let dbInstance = event.target.result;

        if (!dbInstance.objectStoreNames.contains(DB.COVER_STORE_NAME)) {
          const store = dbInstance.createObjectStore(DB.COVER_STORE_NAME, { keyPath: "id" });
          store.createIndex("folderPath_filename", ["folderPath", "filename"], { unique: true });
          store.createIndex("folderPath", "folderPath", { unique: false });
          store.createIndex("uniqueId", "uniqueId", { unique: true });
          store.createIndex("pageCount", "pageCount", { unique: false });
          store.createIndex("hidden", "hidden", { unique: false });
        } else {
          const transaction = event.target.transaction;
          const store = transaction.objectStore(DB.COVER_STORE_NAME);

          if (!store.indexNames.contains("uniqueId")) {
            store.createIndex("uniqueId", "uniqueId", { unique: true });
          }
          if (!store.indexNames.contains("pageCount")) {
            store.createIndex("pageCount", "pageCount", { unique: false });
          }
          if (!store.indexNames.contains("hidden")) {
            store.createIndex("hidden", "hidden", { unique: false });
          }
        }

        if (!dbInstance.objectStoreNames.contains("screenshotStore")) {
          const screenshotStore = dbInstance.createObjectStore("screenshotStore", { keyPath: "id" });
          screenshotStore.createIndex("bookUniqueId", "bookUniqueId", { unique: false });
        }
      };
    });
  },

  assignId: async function (recordId, uniqueId) {
    if (!DB.instance) {
      UI.Toast.show("DB.assignId: Database not initialized.", "error");
      return false;
    }

    return new Promise((resolve, reject) => {
      const transaction = DB.instance.transaction([DB.COVER_STORE_NAME], "readwrite");
      const store = transaction.objectStore(DB.COVER_STORE_NAME);

      const getRequest = store.get(recordId);
      getRequest.onerror = (event) => {
        UI.Toast.show(`DB.assignId: Error getting record ${recordId}: ${event.target.error}`, "error");
        console.error("DB.assignId: Error getting record", recordId, event.target.error);
        reject(event.target.error);
      };

      getRequest.onsuccess = (event) => {
        const existingRecord = event.target.result;
        if (!existingRecord) {
          UI.Toast.show(`DB.assignId: Record not found for ID ${recordId}`, "warning");
          resolve(false);
          return;
        }

        existingRecord.uniqueId = uniqueId;

        const putRequest = store.put(existingRecord);
        putRequest.onerror = (event) => {
          UI.Toast.show(`Error assigning unique ID ${uniqueId} to ${recordId}: ${event.target.error}`, "error");
          console.error("DB.assignId: Error assigning unique ID", uniqueId, "to", recordId, event.target.error);
          reject(event.target.error);
        };

        putRequest.onsuccess = () => resolve(true);
      };
    });
  },

  getHighlightStorageKey: function (pdfName) {
    return `readmap-highlights-${pdfName.replace(/[^a-zA-Z0-9]/g, "-")}`;
  },

  getLocalStorageKey: function (pdfName) {
    return `readmap-stickyNotes-${pdfName.replace(/[^a-zA-Z0-9]/g, "-")}`;
  },

  getLastViewStorageKey: function (pdfName) {
    return `readmap-lastView-${pdfName.replace(/[^a-zA-Z0-9]/g, "-")}`;
  },

  updateLastAnnotated: async function (bookUniqueId) {
    if (!DB.instance) {
      UI.Toast.show("DB.updateLastAnnotated: Database not initialized.", "error");
      return false;
    }

    if (!bookUniqueId) return false;

    return new Promise((resolve, reject) => {
      const transaction = DB.instance.transaction([DB.COVER_STORE_NAME], "readwrite");
      const store = transaction.objectStore(DB.COVER_STORE_NAME);
      const index = store.index("uniqueId");
      const getRequest = index.get(bookUniqueId);

      getRequest.onsuccess = (event) => {
        const record = event.target.result;
        if (record) {
          record.lastAnnotated = Date.now();
          const putRequest = store.put(record);
          putRequest.onsuccess = () => {
            Shelf.bookWasJustUpdated = true;
            resolve(true);
          };
          putRequest.onerror = (putEvent) => {
            console.error("DB.updateLastAnnotated: Error putting updated record:", putEvent.target.error);
            reject(putEvent.target.error);
          };
        } else {
          resolve(false);
        }
      };

      getRequest.onerror = (event) => {
        console.error("DB.updateLastAnnotated: Error getting cover record:", event.target.error);
        reject(event.target.error);
      };
    });
  },
};

const UI = {
  mainAppContainer: document.getElementById("container"),
  progressBarContainer: document.getElementById("progressBarContainer"),
  progressBar: document.getElementById("progressBar"),
  folderNameDisplay: document.getElementById("folderNameDisplay"),
  folderSelectContainer: document.getElementById("folderSelectContainer"),
  folderInputElement: document.getElementById("folderInput"),
  reselectPrompt: document.getElementById("reselectPrompt"),
  reselectMessage: document.getElementById("reselectMessage"),
  randomPdfButton: document.getElementById("randomPdfButton"),
  sortControl: document.getElementById("sortControl"),
  sortOptionButtons: document.getElementById("sortControl")?.querySelectorAll(".sort-option"),
  searchContainer: document.querySelector(".search-container"),
  searchInput: document.getElementById("searchInput"),
  bookshelfContainer: document.getElementById("bookshelfContainer"),
  coversGrid: document.getElementById("coversGrid"),
  pageLoadProgressElement: document.getElementById("pageLoadProgress"),
  pageLoadProgressText: document.getElementById("pageLoadProgress")?.querySelector(".progress-text"),
  backToBookshelfButton: document.getElementById("backToBookshelfButton"),
  stickyNoteElement: document.getElementById("stickyNote"),
  stickyNoteTextarea: document.getElementById("stickyNoteTextarea"),

  DOM: {
    init: function () {
      if (UI.folderInputElement) UI.folderInputElement.addEventListener("change", Folder.handleInput);
      if (UI.stickyNoteTextarea) UI.stickyNoteTextarea.addEventListener("blur", Note.handleEditorBlur);
      if (UI.stickyNoteTextarea) UI.stickyNoteTextarea.addEventListener("input", Note.updateSize);
      if (UI.searchInput) UI.searchInput.addEventListener("input", Shelf._filter);
      if (UI.randomPdfButton) UI.randomPdfButton.addEventListener("click", Shelf.handleRandomButtonClick);
      if (UI.backToBookshelfButton) UI.backToBookshelfButton.addEventListener("click", Route._toHome);
      if (UI.sortOptionButtons) {
        UI.sortOptionButtons.forEach((button) => {
          button.addEventListener("click", async () => {
            const newSortOrder = button.dataset.value;
            await Shelf.updateSort(newSortOrder);
          });
        });
      } else UI.Toast.show("UI.DOM.init: Could not find sort option buttons to attach listeners.", "error");
    },
  },

  Key: {
    init: function () {
      window.addEventListener("keydown", (e) => {
        if (UI.bookshelfContainer && UI.bookshelfContainer.style.display !== "none") {
          if (e.code === "KeyO") {
            if (document.activeElement === UI.searchInput) return;
            e.preventDefault();
            if (UI.folderInputElement) UI.folderInputElement.click();
            else UI.Toast.show("UI.Key.init: folderInputElement not found for 'O' shortcut.", "error");
          }

          if (e.key === "/") {
            e.preventDefault();
            if (UI.searchInput && UI.searchContainer) {
              UI.searchContainer.classList.add("visible");
              setTimeout(() => {
                UI.searchInput.focus();
                UI.searchInput.select();
              }, 0);
            } else {
              if (!UI.searchInput) UI.Toast.show("UI.Key.init: searchInput element not found for '/' shortcut.", "error");
              if (!UI.searchContainer) UI.Toast.show("UI.Key.init: searchContainer element not found for '/' shortcut.", "error");
            }
          }

          if (e.code === "Escape") {
            if (document.activeElement === UI.searchInput) {
              e.preventDefault();
              UI.searchInput.value = "";
              UI.searchInput.blur();
              if (UI.searchContainer) UI.searchContainer.classList.remove("visible");
              Shelf._filter();
            }
          }
          return;
        }

        if (UI.mainAppContainer && UI.mainAppContainer.style.display !== "none") {
          if (Note.isEditing && document.activeElement === UI.stickyNoteTextarea) {
            if (e.code === "Escape") {
              e.preventDefault();
              UI.stickyNoteTextarea.blur();
            }
            return;
          }

          if (
            document.activeElement &&
            (document.activeElement.tagName === "TEXTAREA" || document.activeElement.tagName === "INPUT") &&
            !(Note.isEditing && document.activeElement === UI.stickyNoteTextarea)
          ) {
            return;
          }

          switch (e.code) {
            case "Space":
              if (!Highlight.isActive && !Note.isEditing && !Stage.isEraserActive) {
                e.preventDefault();
                if (document.activeElement) document.activeElement.blur();
                const pointerPosSpace = Stage.konvaStage ? Stage.konvaStage.getPointerPosition() : null;
                if (pointerPosSpace) {
                  const started = Highlight.start(pointerPosSpace, Stage.konvaStage, Stage.annotationLayer);
                  if (started && Stage.konvaStage) {
                    Stage.konvaStage.on("mousedown.highlighting touchstart.highlighting", Helpers.preventClickPropagation);
                  }
                }
              }
              break;

            case "KeyS":
              if (!Highlight.isActive && !Note.isEditing && !Stage.isEraserActive) {
                e.preventDefault();
                if (document.activeElement) document.activeElement.blur();
                const pointerPosS = Stage.konvaStage ? Stage.konvaStage.getPointerPosition() : null;
                if (pointerPosS) {
                  const stagePointerS = Helpers.getRelativePointerPosition(Stage.konvaStage);
                  if (stagePointerS) Note.add(Stage.konvaStage, stagePointerS);
                }
              }
              break;

            case "KeyD":
              if (!Highlight.isActive && !Note.isEditing && !Stage.isEraserActive) {
                e.preventDefault();
                if (document.activeElement) document.activeElement.blur();
                const pointerPosD = Stage.konvaStage ? Stage.konvaStage.getPointerPosition() : null;
                if (pointerPosD) {
                  const shapeUnderPointer = Stage.annotationLayer.getIntersection(pointerPosD);
                  if (shapeUnderPointer) {
                    let targetGroup = shapeUnderPointer;
                    while (targetGroup && (!targetGroup.id() || !targetGroup.id().startsWith("note_")) && targetGroup.getParent()) {
                      targetGroup = targetGroup.getParent();
                    }
                    if (targetGroup && targetGroup.id() && targetGroup.id().startsWith("note_")) {
                      Note.edit(targetGroup, Stage.konvaStage);
                    } else {
                      UI.Toast.show("No sticky note found under cursor.", "error");
                    }
                  } else {
                    UI.Toast.show("Point cursor over a sticky note to edit it.", "info");
                  }
                }
              }
              break;

            case "Escape":
              if (Highlight.isActive) Highlight.cancel(Stage.konvaStage, Stage.annotationLayer);
              if (Stage.isEraserActive) Eraser.toggle();
              if (Stage.selectedScreenshotGroup) {
                Stage.selectedScreenshotGroup.find(".scaleButton").forEach((btn) => btn.visible(false));
                Stage.transformer.nodes([]);
                Stage.selectedScreenshotGroup = null;
                Stage.annotationLayer.batchDraw();
              }
              break;

            case "KeyZ":
              if (!e.metaKey && !e.ctrlKey && !Highlight.isActive && !Note.isEditing && !Stage.isEraserActive && Stage.konvaStage) {
                e.preventDefault();
                const pointerZ = Stage.konvaStage.getPointerPosition();
                if (pointerZ) Stage.zoomIn(pointerZ);
              }
              break;

            case "KeyX":
              if (!e.metaKey && !e.ctrlKey && !Highlight.isActive && !Note.isEditing && !Stage.isEraserActive && Stage.konvaStage) {
                e.preventDefault();
                const pointerX = Stage.konvaStage.getPointerPosition();
                if (pointerX) Stage.zoomOut(pointerX);
              }
              break;

            case "KeyE":
              if (!Note.isEditing) {
                e.preventDefault();
                Eraser.toggle();
              }
              break;
          }
        }
      });

      window.addEventListener("keyup", (e) => {
        if (UI.mainAppContainer && UI.mainAppContainer.style.display === "none") return;
        if (e.code === "Space" && Highlight.isActive) {
          Highlight.finish(Stage.konvaStage, Stage.annotationLayer);
          if (document.activeElement) document.activeElement.blur();
        }
      });
    },
  },

  Gesture: {
    init: function () {
      window.addEventListener("mouseup", Highlight.handleMouseUpWindow);
      window.addEventListener("touchend", Highlight.handleTouchEndWindow);
      window.addEventListener("resize", Stage.handleWindowResize);
      window.addEventListener("paste", Helpers.handleAppPaste);
      window.addEventListener("pagehide", Book.handlePageHide);

      if (Stage.konvaStage) {
        Stage.konvaStage.on("click tap", Stage.handleClickTap);
        Stage.konvaStage.on("wheel", Stage.handleWheel);
        Stage.konvaStage.on("mousedown.highlight", Highlight.handleStageStartInteraction);
        Stage.konvaStage.on("mousemove.highlight", Highlight.handleStageMoveInteraction);
        Stage.konvaStage.on("touchstart", Stage.handleAppTouchstart);
        Stage.konvaStage.on("touchmove", Stage.handleAppTouchmove);
        Stage.konvaStage.on("touchend", Stage.handleAppTouchend);
      }
      if (Stage.transformer) Stage.transformer.on("transformend", Stage.handleTransformerEnd);
      if (Stage.annotationLayer) Stage.annotationLayer.on("mouseover", Stage.handleAnnotationLayerMouseover);
    },
  },

  Toast: {
    toastContainer: null,
    isBlurActive: false,

    _create: function () {
      if (!this.toastContainer) {
        this.toastContainer = document.createElement("div");
        this.toastContainer.className = "toast-container";
        document.body.appendChild(this.toastContainer);
      }
    },

    show: function (message, type = "info", duration = 3000) {
      this._create();

      const toastElement = document.createElement("div");
      toastElement.className = `toast toast--${type}`;
      toastElement.setAttribute("role", "alert");
      toastElement.setAttribute("aria-live", "assertive");

      const iconSpan = document.createElement("span");
      iconSpan.className = "toast-icon";

      switch (type) {
        case "error":
          iconSpan.innerHTML = "&#x2717;";
          break;
        case "warning":
          iconSpan.innerHTML = "&#x26A0;";
          break;
        case "success":
          iconSpan.innerHTML = "&#x2713;";
          break;
        default:
          iconSpan.innerHTML = "&#x2139;";
          break;
      }

      const messageSpan = document.createElement("span");
      messageSpan.className = "toast-message";
      messageSpan.textContent = message;

      const closeButton = document.createElement("button");
      closeButton.className = "toast-close-button";
      closeButton.innerHTML = "&#x2717;";
      closeButton.setAttribute("aria-label", "Close notification");

      toastElement.appendChild(iconSpan);
      toastElement.appendChild(messageSpan);
      toastElement.appendChild(closeButton);
      this.toastContainer.appendChild(toastElement);

      // if (!this.isBlurActive) {
      //   if (UI.mainAppContainer) UI.mainAppContainer.classList.add("body-blur-for-toast");
      //   if (UI.bookshelfContainer) UI.bookshelfContainer.classList.add("body-blur-for-toast");
      //   this.isBlurActive = true;
      // }

      requestAnimationFrame(() => {
        toastElement.classList.add("toast-visible");
      });

      const hideToast = () => {
        toastElement.classList.remove("toast-visible");
        setTimeout(() => {
          toastElement.remove();
          if (this.toastContainer.children.length === 0) {
            if (UI.mainAppContainer) UI.mainAppContainer.classList.remove("body-blur-for-toast");
            if (UI.bookshelfContainer) UI.bookshelfContainer.classList.remove("body-blur-for-toast");
            this.isBlurActive = false;
          }
        }, 300);
      };

      closeButton.onclick = hideToast;

      if (duration > 0) setTimeout(hideToast, duration);
      return toastElement;
    },
  },

  init: function () {
    UI.DOM.init();
    UI.Key.init();
    UI.Gesture.init();
  },
};

const Route = {
  currentView: "bookshelf",
  currentBookUniqueId: null,

  _parseHash: function () {
    const hash = window.location.hash;
    if (hash && hash.startsWith("#/pdf/")) {
      const id = hash.substring("#/pdf/".length);
      if (id && id.length > 10) return id;
    }
    return null;
  },

  _updatePreviousBookTimestamp: async function (bookId, hadAnnotations) {
    if (bookId && hadAnnotations) await DB.updateLastAnnotated(bookId);
  },

  handleChange: async function () {
    const previousBookIdToUpdate = Route.currentBookUniqueId;
    const sessionHadAnnotations = Book.hasAnnotatedInSession;
    let isNavigatingAwayFromPreviousBook = false;

    if (UI.reselectPrompt) UI.reselectPrompt.style.display = "none";
    else console.warn("[Route.handleChange] Could not find reselectPrompt to hide it initially.");

    const uniqueId = this._parseHash();

    if (uniqueId) {
      if (previousBookIdToUpdate && previousBookIdToUpdate !== uniqueId) {
        isNavigatingAwayFromPreviousBook = true;
      }
      await this._toBookmap(uniqueId);
    } else {
      if (previousBookIdToUpdate) isNavigatingAwayFromPreviousBook = true;
      await this._toBookshelf();
    }

    if (isNavigatingAwayFromPreviousBook) {
      await this._updatePreviousBookTimestamp(previousBookIdToUpdate, sessionHadAnnotations);
    }
  },

  _toBookmap: async function (uniqueId) {
    if (!UI.backToBookshelfButton) {
      window.location.hash = "";
      return;
    }

    let coverRecord = await Shelf.getById(uniqueId);

    if (!coverRecord) {
      UI.Toast.show("Could not find the specified book. Returning to bookshelf.", "error");
      window.location.hash = "";
      return;
    }

    Route.currentView = "pdf";
    if (UI.searchContainer) UI.searchContainer.style.display = "none";
    if (UI.randomPdfButton) UI.randomPdfButton.style.display = "none";
    if (UI.coversGrid) UI.coversGrid.style.display = "none";
    if (UI.sortControl) UI.sortControl.style.display = "none";

    UI.mainAppContainer.style.display = "block";

    UI.backToBookshelfButton.style.removeProperty("display");
    UI.backToBookshelfButton.style.display = "flex";

    let fileToLoad = null;
    const expectedFilename = coverRecord.filename;
    const expectedFolderPath = coverRecord.folderPath;
    if (Folder.currentFiles && expectedFilename && expectedFolderPath) {
      fileToLoad = Folder.currentFiles.find((f) => f.name === expectedFilename && f.webkitRelativePath && f.webkitRelativePath.startsWith(expectedFolderPath + "/"));
    }

    if (fileToLoad) {
      if (!UI.progressBarContainer || !UI.pageLoadProgressElement) {
        UI.Toast.show("UI elements missing. Please reload folder to view this book.", "error");
        window.location.hash = "";
        return;
      }
      await Book.load(fileToLoad, uniqueId);
    } else {
      console.log(`Cannot load PDF (ID: ${uniqueId}). File object not available in this session or folder mismatch.`);
      if (!UI.reselectPrompt || !UI.reselectMessage || !UI.progressBarContainer || !UI.pageLoadProgressElement) {
        console.error("[Route._toBookmap] Cannot display reselect prompt: Missing required prompt or progress elements.");
        window.location.hash = "";
        return;
      }

      UI.reselectMessage.textContent = `Please select the folder containing '${coverRecord.filename}' to view this book.`;
      UI.reselectPrompt.style.display = "block";

      UI.progressBarContainer.style.display = "none";
      if (UI.pageLoadProgressElement) UI.pageLoadProgressElement.style.display = "none";

      Route.currentBookUniqueId = uniqueId;
    }
  },

  _toBookshelf: async function () {
    if (!UI.backToBookshelfButton || !UI.progressBarContainer || !UI.pageLoadProgressElement) {
      console.error("[Route._toBookshelf] Bookshelf View Error: Missing required UI elements (button, progress).");
      return;
    }

    Route.currentView = "bookshelf";
    Route.currentBookUniqueId = null;
    Book.isPdfLoadingCancelled = true;
    if (UI.pageLoadProgressElement) UI.pageLoadProgressElement.style.display = "none";

    UI.mainAppContainer.style.display = "none";
    UI.bookshelfContainer.style.display = "flex";
    if (UI.searchContainer) UI.searchContainer.style.display = "flex";
    if (UI.randomPdfButton) UI.randomPdfButton.style.display = "flex";
    if (UI.coversGrid) UI.coversGrid.style.display = "grid";
    if (UI.sortControl) UI.sortControl.style.display = "inline-flex";
    UI.backToBookshelfButton.style.removeProperty("display");
    UI.backToBookshelfButton.style.display = "none";

    const lastFolderPath = localStorage.getItem(Folder.FOLDER_HANDLE_KEY);
    const animateCovers = Shelf.bookWasJustUpdated;

    if (lastFolderPath && DB.instance) {
      if (UI.folderNameDisplay) UI.folderNameDisplay.textContent = lastFolderPath;
      if (UI.folderSelectContainer) UI.folderSelectContainer.classList.add("folder-selected");
      try {
        await Shelf.render(animateCovers);
      } catch (error) {
        console.error("Error calling Shelf.render from _toBookshelf:", error);
        if (UI.folderNameDisplay) UI.folderNameDisplay.textContent = "~error";
        if (UI.folderSelectContainer) UI.folderSelectContainer.classList.remove("folder-selected");
        if (UI.coversGrid) UI.coversGrid.innerHTML = "<p>Error loading books.</p>";
      }
    } else {
      if (UI.folderNameDisplay) UI.folderNameDisplay.textContent = "(o)pen folder";
      if (UI.folderSelectContainer) UI.folderSelectContainer.classList.remove("folder-selected");
      if (UI.coversGrid) UI.coversGrid.innerHTML = "";
    }
    Shelf.bookWasJustUpdated = false;
  },

  _toHome: async function () {
    if (Route.currentBookUniqueId && Book.hasAnnotatedInSession) {
      await DB.updateLastAnnotated(Route.currentBookUniqueId);
    }

    Book.isPdfLoadingCancelled = true;
    if (UI.progressBarContainer) UI.progressBarContainer.style.display = "none";
    if (UI.progressBar) UI.progressBar.style.width = "0%";
    if (UI.pageLoadProgressElement) UI.pageLoadProgressElement.style.display = "none";

    if (window.hideProgressTimeout) {
      clearTimeout(window.hideProgressTimeout);
      window.hideProgressTimeout = null;
    }

    window.location.hash = "";
  },
};

const Folder = {
  FOLDER_HANDLE_KEY: "lastFolderHandle",
  currentFiles: [],

  _prepare: async function (files, folderPath) {
    if (UI.folderSelectContainer) UI.folderSelectContainer.classList.remove("folder-selected");
    if (UI.coversGrid) UI.coversGrid.innerHTML = "";

    if (!files || files.length === 0) {
      if (UI.folderNameDisplay) UI.folderNameDisplay.textContent = "Empty folder or no files selected.";
      Folder.currentFiles = [];
      return { pdfFiles: [], extractionPotentiallyNeeded: false, isEmpty: true };
    }

    const pdfFiles = Array.from(files).filter((file) => file.type === "application/pdf" && !file.name.startsWith("._"));
    Folder.currentFiles = pdfFiles;

    if (pdfFiles.length === 0) {
      if (UI.folderNameDisplay) UI.folderNameDisplay.textContent = "No PDF files found in the selection.";
      if (UI.progressBarContainer) UI.progressBarContainer.classList.remove("is-visible");
      return { pdfFiles: [], extractionPotentiallyNeeded: false, isEmpty: true };
    }

    let extractionPotentiallyNeeded = false;
    const initialCacheChecks = pdfFiles.map((file) => Shelf.getOne(folderPath, file.name));
    const initialCacheResults = await Promise.all(initialCacheChecks);

    for (let i = 0; i < pdfFiles.length; i++) {
      const file = pdfFiles[i];
      const cached = initialCacheResults[i];
      if (!cached || cached.lastModified !== file.lastModified || typeof cached.pageCount !== "number") {
        extractionPotentiallyNeeded = true;
        break;
      }
    }

    if (UI.progressBar) UI.progressBar.style.width = "0%";
    if (extractionPotentiallyNeeded) {
      if (UI.progressBarContainer) UI.progressBarContainer.classList.add("is-visible");
    } else {
      if (UI.progressBarContainer) UI.progressBarContainer.classList.remove("is-visible");
    }
    return { pdfFiles, extractionPotentiallyNeeded, isEmpty: false };
  },

  _process: async function (file, folderPath) {
    let coverRecord = null;
    try {
      const existingCover = await Shelf.getOne(folderPath, file.name);

      if (existingCover && existingCover.lastModified === file.lastModified && typeof existingCover.pageCount === "number") {
        if (!existingCover.uniqueId && existingCover.id) {
          try {
            const newUniqueId = crypto.randomUUID();
            const success = await DB.assignId(existingCover.id, newUniqueId);
            if (success) {
              existingCover.uniqueId = newUniqueId;
            } else {
              console.warn(`Folder._process: DB.assignId reported failure for record ${existingCover.id}.`);
            }
          } catch (dbError) {
            console.error(`Folder._process: Error assigning uniqueId to ${existingCover.id}`, dbError);
          }
        }
        coverRecord = existingCover;
      } else {
        const reason = !existingCover ? "new file" : existingCover.lastModified !== file.lastModified ? "modified" : "missing page count";
        console.log(`Extracting/updating cover for ${file.name} (Reason: ${reason})...`);

        const { coverDataUrl, pageCount } = await Shelf.Cover.extract(file);

        if (coverDataUrl !== null && pageCount !== null) {
          coverRecord = await Shelf.Cover.save(folderPath, file, coverDataUrl, pageCount, null);
        } else {
          console.warn(`Failed to extract cover and/or page count for ${file.name}`);
          coverRecord = null;
        }
      }
    } catch (error) {
      console.error(`Folder._process: Error processing file ${file.name}:`, error);
      coverRecord = null;
    }
    return coverRecord;
  },

  _finalize: function (folderPath, totalPdfs) {
    setTimeout(() => {
      if (UI.progressBarContainer) UI.progressBarContainer.classList.remove("is-visible");
      if (UI.progressBar) UI.progressBar.style.width = "0%";
    }, 300);

    localStorage.setItem(Folder.FOLDER_HANDLE_KEY, folderPath);
    if (UI.folderSelectContainer) UI.folderSelectContainer.classList.add("folder-selected");
    if (UI.folderNameDisplay) UI.folderNameDisplay.textContent = folderPath;

    Shelf.sortOrderType = "modified";
    localStorage.setItem(Shelf.SORT_ORDER_KEY, Shelf.sortOrderType);
    Shelf.updateSort();
  },

  extract: async function (files, folderPath) {
    const prepResult = await Folder._prepare(files, folderPath);
    if (prepResult.isEmpty) return;

    const { pdfFiles } = prepResult;
    let processedCount = 0;
    const totalPdfs = pdfFiles.length;

    for (const file of pdfFiles) {
      const coverRecord = await Folder._process(file, folderPath);
      if (coverRecord) Shelf.Cover.add(coverRecord);

      processedCount++;
      const progress = totalPdfs > 0 ? (processedCount / totalPdfs) * 100 : 100;
      if (UI.progressBarContainer && UI.progressBarContainer.classList.contains("is-visible") && UI.progressBar) {
        UI.progressBar.style.width = `${progress}%`;
      }

      if (processedCount === totalPdfs) Folder._finalize(folderPath, totalPdfs);
    }

    if (totalPdfs === 0 && !prepResult.isEmpty) {
      if (UI.progressBarContainer) UI.progressBarContainer.classList.remove("is-visible");
      if (UI.folderNameDisplay) UI.folderNameDisplay.textContent = folderPath;
      Shelf.Cover.render([]);
    }
  },

  handleInput: async function (event) {
    const files = event.target.files;
    if (files && files.length > 0) {
      const firstFile = files[0];
      const relativePath = firstFile.webkitRelativePath;
      const folderPath = relativePath ? relativePath.split("/")[0] : "";

      if (folderPath) {
        if (UI.folderNameDisplay) UI.folderNameDisplay.textContent = folderPath;
        if (UI.reselectPrompt) UI.reselectPrompt.style.display = "none";

        const currentHash = window.location.hash;
        let uniqueIdFromHash = Helpers.getUniqueIdFromUrl(currentHash);

        let specificBookLoaded = false;
        if (uniqueIdFromHash) {
          const coverRecord = await Shelf.getById(uniqueIdFromHash);
          if (coverRecord) {
            const { filename: expectedFilename, folderPath: expectedFolderPath } = coverRecord;
            if (folderPath === expectedFolderPath) {
              const fileToLoad = Array.from(files).find((f) => f.name === expectedFilename && f.webkitRelativePath && f.webkitRelativePath.startsWith(expectedFolderPath + "/"));
              if (fileToLoad) {
                Folder.currentFiles = Array.from(files).filter((file) => file.type === "application/pdf" && !file.name.startsWith("._"));
                localStorage.setItem(Folder.FOLDER_HANDLE_KEY, folderPath);
                if (UI.folderSelectContainer) UI.folderSelectContainer.classList.add("folder-selected");
                if (UI.folderNameDisplay) UI.folderNameDisplay.textContent = folderPath;
                await Book.load(fileToLoad, uniqueIdFromHash);
                specificBookLoaded = true;
              } else console.warn(`Folder.handleInput: Book's file '${expectedFilename}' not found in selected folder '${folderPath}'.`);
            } else console.warn(`Folder.handleInput: Selected folder '${folderPath}' does not match book's expected folder '${expectedFolderPath}'.`);
          } else console.warn(`Folder.handleInput: No metadata in DB for book ID ${uniqueIdFromHash} from URL.`);
        }

        if (!specificBookLoaded) {
          Folder.currentFiles = Array.from(files).filter((file) => file.type === "application/pdf" && !file.name.startsWith("._"));
          await Folder.extract(Folder.currentFiles, folderPath);
        }
      } else {
        if (UI.folderNameDisplay) UI.folderNameDisplay.textContent = "Could not identify folder.";
        Folder.currentFiles = [];
      }
    }
    if (event.target) event.target.value = null;
  },

  error: function () {
    if (UI.folderNameDisplay) UI.folderNameDisplay.textContent = "~error";
    if (UI.folderSelectContainer) UI.folderSelectContainer.classList.remove("folder-selected");
    if (UI.coversGrid) UI.coversGrid.innerHTML = "<p>Error initializing. Please try reloading.</p>";
  },

  init: function () {
    if (UI.folderNameDisplay) UI.folderNameDisplay.textContent = "(o)pen folder";
    if (UI.folderSelectContainer) UI.folderSelectContainer.classList.remove("folder-selected");

    const lastFolderPath = localStorage.getItem(Folder.FOLDER_HANDLE_KEY);
    if (!lastFolderPath) {
      if (UI.coversGrid) UI.coversGrid.innerHTML = "";
    }
  },
};

const Shelf = {
  SORT_ORDER_KEY: "readmap-sort-order",
  titlesMap: {},
  sortOrderType: "modified",
  showHiddenBooks: false,
  bookWasJustUpdated: false,

  Cover: {
    draw: function (record) {
      if (!record || !record.coverDataUrl) return null;
      if (record.hidden && !Shelf.showHiddenBooks) {
        return null;
      }

      const coverItem = document.createElement("div");
      coverItem.className = "coverItem";
      coverItem.dataset.filename = record.filename;
      coverItem.dataset.hidden = record.hidden ? "true" : "false";

      const hideButton = document.createElement("button");
      hideButton.className = "hide-button";
      hideButton.innerHTML = "×";
      hideButton.title = "Hide book";

      const img = document.createElement("img");
      img.src = record.coverDataUrl;
      img.alt = `Cover for ${record.filename}`;
      img.onerror = () => {
        const placeholderSVG = `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 150' fill='%23ddd'%3E%3Crect width='100' height='150' /%3E%3Cpath d='M30 40h40v70H30z' fill='%23fff'/%3E%3C/svg%3E`;
        img.src = placeholderSVG;
        img.alt = `Missing cover for ${record.filename}`;
      };

      const tooltipSpan = Shelf.Cover._addTooltip(coverItem, record);

      coverItem.appendChild(hideButton);
      coverItem.appendChild(img);
      coverItem.appendChild(tooltipSpan);

      return { coverItem, img, hideButton, tooltipSpan };
    },

    _addTooltip: function (coverItem, record) {
      const tooltipSpan = document.createElement("span");
      tooltipSpan.className = "cover-tooltip";
      let trimmedFilename = record.filename.trim();
      trimmedFilename = trimmedFilename.replace("’", "'");

      if (!Shelf.titlesMap[trimmedFilename]) {
        // console.warn(`Title mapping missing for filename: ${JSON.stringify(record.filename)} (trimmed to: ${JSON.stringify(trimmedFilename)})`);
      }
      let mappedTitleOrFilename = Shelf.titlesMap[trimmedFilename] || record.filename;

      if (mappedTitleOrFilename.toLowerCase().endsWith(".pdf")) {
        mappedTitleOrFilename = mappedTitleOrFilename.substring(0, mappedTitleOrFilename.length - 4);
      }

      const titleParts = mappedTitleOrFilename.split(" - ");
      const bookTitle = titleParts[0];
      const bookDetails = titleParts.length > 1 ? titleParts.slice(1).join(" - ") : "";

      const titleSpanElement = document.createElement("span");
      titleSpanElement.className = "tooltip-title";
      titleSpanElement.textContent = bookTitle;
      tooltipSpan.appendChild(titleSpanElement);

      if (bookDetails) {
        const detailsSpan = document.createElement("span");
        detailsSpan.className = "tooltip-details";
        detailsSpan.textContent = bookDetails;
        tooltipSpan.appendChild(detailsSpan);
      }

      return tooltipSpan;
    },

    _addCover: function (coverItem, img, hideButton, record) {
      hideButton.onclick = async (e) => {
        e.stopPropagation();
        try {
          const transaction = DB.instance.transaction([DB.COVER_STORE_NAME], "readwrite");
          const store = transaction.objectStore(DB.COVER_STORE_NAME);
          const updatedRecord = { ...record, hidden: true };
          await store.put(updatedRecord);
          coverItem.dataset.hidden = "true";
          coverItem.classList.add("coverItem-hiding");

          setTimeout(() => {
            if (!Shelf.showHiddenBooks) {
              coverItem.remove();
            } else {
              coverItem.classList.remove("coverItem-hiding");
            }
          }, 300);
        } catch (error) {
          console.error("Error hiding book:", error);
          UI.Toast.show("Failed to hide book. Please try again.", "error");
        }
      };

      coverItem.addEventListener("click", async () => {
        let uniqueId = record.uniqueId;
        if (!uniqueId && record.id) {
          try {
            const newUniqueId = crypto.randomUUID();
            const success = await DB.assignId(record.id, newUniqueId);
            if (success) {
              uniqueId = newUniqueId;
              record.uniqueId = uniqueId;
            } else {
              return;
            }
          } catch (error) {
            console.error(`Shelf.Cover._addCover: Error assigning uniqueId to ${record.id}`, error);
            UI.Toast.show(`Failed to update database record for ${record.filename}. Cannot assign ID.`, "error");
            return;
          }
        }
        if (uniqueId) {
          const newHashUrl = `#/pdf/${uniqueId}`;
          try {
            window.location.assign(newHashUrl);
          } catch (assignError) {
            console.error("Error navigating with window.location.assign:", assignError);
            UI.Toast.show("Error trying to navigate to the selected book.", "error");
          }
        } else {
          UI.Toast.show("Could not find or assign a unique ID for this book.", "error");
        }
      });
    },

    _addFlap: function (record, img, coverItem) {
      function applyFlapStyle(style) {
        coverItem.classList.remove("flap-white", "flap-black");
        coverItem.classList.add(style);
      }

      if (record.flapStyle) {
        applyFlapStyle(record.flapStyle);
      } else {
        img.onload = async function () {
          try {
            const canvas = document.createElement("canvas");
            const w = img.naturalWidth || img.width;
            const h = img.naturalHeight || img.height;
            if (w === 0 || h === 0) return;
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext("2d");
            ctx.drawImage(img, 0, 0, w, h);
            const sampleHeight = Math.floor(h / 4);
            const imageData = ctx.getImageData(0, 0, w, sampleHeight);
            const data = imageData.data;
            let total = 0;
            let count = 0;
            for (let i = 0; i < data.length; i += 4) {
              const r = data[i];
              const g = data[i + 1];
              const b = data[i + 2];
              const brightness = 0.299 * r + 0.587 * g + 0.114 * b;
              total += brightness;
              count++;
            }
            const avg = total / count;
            let flapStyle = avg > 220 ? "flap-black" : "flap-white";
            applyFlapStyle(flapStyle);
            if (DB.instance && record.id) {
              const transaction = DB.instance.transaction([DB.COVER_STORE_NAME], "readwrite");
              const store = transaction.objectStore(DB.COVER_STORE_NAME);

              const getRequest = store.get(record.id);

              getRequest.onsuccess = (event) => {
                const recordToUpdate = event.target.result;
                if (recordToUpdate) {
                  const updatedRecordData = { ...recordToUpdate, flapStyle: flapStyle };
                  const putRequest = store.put(updatedRecordData);
                  putRequest.onerror = (putEvent) => {
                    console.error("Shelf.Cover._addFlap: Error putting updated flapStyle:", putEvent.target.error);
                  };
                } else {
                  console.warn(`Shelf.Cover._addFlap: Record with id ${record.id} not found for flapStyle update. Style applied visually only.`);
                }
              };
              getRequest.onerror = (event) => {
                console.error("Shelf.Cover._addFlap: Error getting record for flapStyle update:", event.target.error);
              };

              transaction.onerror = (event) => {
                console.error("Shelf.Cover._addFlap: Transaction error during flapStyle update:", event.target.error);
              };
            }
          } catch (e) {
            console.error("Error applying flap style:", e);
            applyFlapStyle("flap-white");
          }
        };
        if (img.complete && img.naturalWidth > 0) {
          img.onload();
        }
      }
    },

    add: function (record) {
      const domElements = Shelf.Cover.draw(record);
      if (!domElements) return null;

      const { coverItem, img, hideButton, tooltipSpan } = domElements;

      Shelf.Cover._addCover(coverItem, img, hideButton, record);
      Shelf.Cover._addFlap(record, img, coverItem);

      UI.coversGrid.appendChild(coverItem);
      return coverItem;
    },

    render: function (coverRecords, animateTransition = true) {
      if (!UI.coversGrid) {
        console.error("Shelf.Cover.render: coversGrid element not found.");
        return;
      }
      const sortedRecords = Shelf._sort(coverRecords || [], Shelf.sortOrderType);

      if (animateTransition) {
        const existingItems = Array.from(UI.coversGrid.querySelectorAll(".coverItem"));
        existingItems.forEach((item) => {
          item.classList.add("coverItem-fade-out");
        });

        setTimeout(() => {
          UI.coversGrid.innerHTML = "";
          sortedRecords.forEach((record) => {
            const coverItem = Shelf.Cover.add(record);
            if (coverItem) {
              coverItem.classList.add("coverItem-fade-in-initial");
            }
          });
          UI.coversGrid.offsetHeight;
          const newItems = UI.coversGrid.querySelectorAll(".coverItem");
          newItems.forEach((item) => {
            item.classList.remove("coverItem-fade-in-initial");
          });
          Shelf._filter();
        }, 300);
      } else {
        UI.coversGrid.innerHTML = "";
        sortedRecords.forEach((record) => {
          Shelf.Cover.add(record);
        });
        Shelf._filter();
      }
    },

    extract: async function (file) {
      return new Promise(async (resolve) => {
        const fileReader = new FileReader();
        fileReader.onload = async function () {
          const typedarray = new Uint8Array(this.result);
          let pdfDoc = null;
          let pageCount = null;
          let coverDataUrl = null;
          try {
            const loadingTask = pdfjsLib.getDocument(typedarray);
            pdfDoc = await loadingTask.promise;
            pageCount = pdfDoc.numPages;

            if (pageCount === 0) {
              resolve({ coverDataUrl: null, pageCount: 0 });
              return;
            }
            const page = await pdfDoc.getPage(1);
            const DESIRED_COVER_WIDTH = 150;
            const COVER_JPEG_QUALITY = 0.8;
            const viewport = page.getViewport({ scale: 1 });
            const scale = DESIRED_COVER_WIDTH / viewport.width;
            const scaledViewport = page.getViewport({ scale: scale });

            const canvas = document.createElement("canvas");
            canvas.width = Math.floor(scaledViewport.width);
            canvas.height = Math.floor(scaledViewport.height);
            const context = canvas.getContext("2d");
            const renderContext = { canvasContext: context, viewport: scaledViewport };

            await page.render(renderContext).promise;
            coverDataUrl = canvas.toDataURL("image/jpeg", COVER_JPEG_QUALITY);
            resolve({ coverDataUrl, pageCount });
          } catch (error) {
            console.error("Error in Shelf.Cover.extract:", error);
            resolve({ coverDataUrl: null, pageCount: pageCount });
          } finally {
            if (pdfDoc) {
              try {
                await pdfDoc.destroy();
              } catch (destroyError) {
                console.error("Error destroying pdfDoc in Shelf.Cover.extract:", destroyError);
              }
            }
          }
        };
        fileReader.onerror = (error) => {
          console.error("FileReader error in Shelf.Cover.extract:", error);
          resolve({ coverDataUrl: null, pageCount: null });
        };
        fileReader.readAsArrayBuffer(file);
      });
    },

    save: async function (folderPath, file, coverDataUrl, pageCount, flapStyle) {
      if (!DB.instance) {
        console.error("Shelf.Cover.save: Database not initialized.");
        UI.Toast.show("Database error. Cannot save cover details.", "error");
        return null;
      }
      return new Promise((resolve, reject) => {
        const transaction = DB.instance.transaction([DB.COVER_STORE_NAME], "readwrite");
        const store = transaction.objectStore(DB.COVER_STORE_NAME);
        const recordId = `${folderPath}-${file.name}`;

        const getRequest = store.get(recordId);
        getRequest.onerror = (event) => {
          console.error("Shelf.Cover.save: Error getting record for potential update", recordId, event.target.error);
          const newUniqueId = crypto.randomUUID();
          const coverRecord = {
            id: recordId,
            uniqueId: newUniqueId,
            folderPath: folderPath,
            filename: file.name,
            lastModified: file.lastModified,
            coverDataUrl: coverDataUrl,
            pageCount: pageCount,
            hidden: false,
            flapStyle: flapStyle || null,
          };
          const putNewRequest = store.put(coverRecord);
          putNewRequest.onsuccess = () => {
            console.log("Shelf.Cover.save: Successfully saved NEW cover (after get error)", recordId, "with new uniqueId", newUniqueId);
            resolve(coverRecord);
          };
          putNewRequest.onerror = (putNewErrorEvent) => {
            console.error("Shelf.Cover.save: Error putting NEW cover (after get error)", recordId, putNewErrorEvent.target.error);
            reject(putNewErrorEvent.target.error);
          };
        };

        getRequest.onsuccess = (event) => {
          const existingRecord = event.target.result;
          let uniqueIdToUse;

          if (existingRecord && existingRecord.uniqueId) {
            uniqueIdToUse = existingRecord.uniqueId;
          } else {
            uniqueIdToUse = crypto.randomUUID();
          }

          const coverRecord = {
            id: recordId,
            uniqueId: uniqueIdToUse,
            folderPath: folderPath,
            filename: file.name,
            lastModified: file.lastModified,
            coverDataUrl: coverDataUrl,
            pageCount: pageCount,
            hidden: existingRecord ? existingRecord.hidden : false,
            flapStyle: flapStyle || (existingRecord ? existingRecord.flapStyle : null),
          };

          const putRequest = store.put(coverRecord);
          putRequest.onsuccess = () => {
            resolve(coverRecord);
          };
          putRequest.onerror = (putErrorEvent) => {
            console.error("Shelf.Cover.save: Error putting cover", recordId, putErrorEvent.target.error);
            reject(putErrorEvent.target.error);
          };
        };
      });
    },

    init: function () {
      if (typeof pdfjsLib === "undefined") {
        console.error("Shelf.Cover.init: pdfjsLib is not defined. Please include the PDF.js library in your HTML.");
        if (UI.folderNameDisplay) UI.folderNameDisplay.textContent = "~error: PDF library missing";
        return false;
      }
      return true;
    },

    loadTitles: async function () {
      try {
        if (typeof titleMappings === "undefined" || Object.keys(titleMappings).length === 0) {
          console.warn("Shelf.Cover.loadTitles: global titleMappings object is not defined or is empty. Ensure titles.js is loaded.");
          Shelf.titlesMap = {};
          return;
        }

        const originalMappings = titleMappings;
        Shelf.titlesMap = {};

        for (const key in originalMappings) {
          if (Object.hasOwnProperty.call(originalMappings, key)) {
            const unescapedKey = key.replace(/\\u([\dA-F]{4})/gi, (match, grp) => String.fromCharCode(parseInt(grp, 16)));
            const trimmedKey = unescapedKey.trim();
            Shelf.titlesMap[trimmedKey] = originalMappings[key];
          }
        }
      } catch (error) {
        console.error("Shelf.Cover.loadTitles: Error normalizing title mappings:", error);
        Shelf.titlesMap = {};
      }
    },
  },

  getAll: async function (folderPath) {
    if (!DB.instance) return [];
    return new Promise((resolve, reject) => {
      const transaction = DB.instance.transaction([DB.COVER_STORE_NAME], "readonly");
      const store = transaction.objectStore(DB.COVER_STORE_NAME);
      const index = store.index("folderPath");
      const request = index.getAll(folderPath);
      request.onsuccess = (event) => resolve(event.target.result || []);
      request.onerror = (event) => reject(event.target.error);
    });
  },

  getOne: async function (folderPath, filename) {
    if (!DB.instance) return null;
    return new Promise((resolve, reject) => {
      const transaction = DB.instance.transaction([DB.COVER_STORE_NAME], "readonly");
      const store = transaction.objectStore(DB.COVER_STORE_NAME);
      const request = store.get(`${folderPath}-${filename}`);
      request.onsuccess = (event) => resolve(event.target.result || null);
      request.onerror = (event) => reject(event.target.error);
    });
  },

  getById: async function (uniqueId) {
    if (!DB.instance) return null;
    return new Promise((resolve, reject) => {
      const transaction = DB.instance.transaction([DB.COVER_STORE_NAME], "readonly");
      const store = transaction.objectStore(DB.COVER_STORE_NAME);
      const index = store.index("uniqueId");
      const request = index.get(uniqueId);

      request.onsuccess = (event) => resolve(event.target.result || null);
      request.onerror = (event) => reject(event.target.error);
    });
  },

  updateSort: async function (newSortOrder = null, forceAnimationState = null) {
    let needsRender = false;
    let animateThisRender;

    if (newSortOrder !== null) {
      if (newSortOrder !== Shelf.sortOrderType) {
        Shelf.sortOrderType = newSortOrder;
        localStorage.setItem(Shelf.SORT_ORDER_KEY, Shelf.sortOrderType);
        needsRender = true;
      }
      animateThisRender = true;
    } else {
      const storedSortOrder = localStorage.getItem(Shelf.SORT_ORDER_KEY) || "modified";
      Shelf.sortOrderType = storedSortOrder;
      needsRender = true;
      animateThisRender = forceAnimationState === null ? true : forceAnimationState;
    }

    if (UI.sortOptionButtons) {
      UI.sortOptionButtons.forEach((button) => {
        button.classList.toggle("active", button.dataset.value === Shelf.sortOrderType);
      });
    } else UI.Toast.show("No sort option buttons found..", "warning");

    if (needsRender) {
      const lastFolderPath = localStorage.getItem(Folder.FOLDER_HANDLE_KEY);
      if (lastFolderPath && DB.instance) {
        try {
          const coversFromDB = await Shelf.getAll(lastFolderPath);
          Shelf.Cover.render(coversFromDB, animateThisRender);
        } catch (error) {
          UI.Toast.show(`Error re-rendering covers after sort change`, "error");
          console.error("Shelf.updateSort: Error re-rendering covers after sort change:", error);
        }
      } else if (lastFolderPath) {
        UI.Toast.show("DB instance not available for re-rendering.", "warning");
      } else {
        Shelf.Cover.render([], animateThisRender);
      }
    }
  },

  _sort: function (covers, sortOrder) {
    return [...covers].sort((a, b) => {
      if (!a || !b) return 0;
      if (sortOrder === "title") {
        const rawTitleA = a.filename?.trim() || "";
        const rawTitleB = b.filename?.trim() || "";
        const cleanRawTitleA = rawTitleA.replace("’", "'");
        const cleanRawTitleB = rawTitleB.replace("’", "'");
        const normalizedA = this.titlesMap[cleanRawTitleA] || cleanRawTitleA;
        const normalizedB = this.titlesMap[cleanRawTitleB] || cleanRawTitleB;
        const titleA = normalizedA.toLowerCase();
        const titleB = normalizedB.toLowerCase();
        if (titleA < titleB) return -1;
        if (titleA > titleB) return 1;
        return 0;
      } else if (sortOrder === "pages") {
        const countA = typeof a.pageCount === "number" ? a.pageCount : 0;
        const countB = typeof b.pageCount === "number" ? b.pageCount : 0;
        return countA - countB;
      } else {
        const effectiveTimestampA = Math.max(a.lastModified || 0, a.lastAnnotated || 0);
        const effectiveTimestampB = Math.max(b.lastModified || 0, b.lastAnnotated || 0);
        return effectiveTimestampB - effectiveTimestampA;
      }
    });
  },

  _filter: function () {
    const searchInput = UI.searchInput;
    if (!searchInput) {
      UI.Toast.show("Shelf._filter: searchInput element not found.", "warning");
      return;
    }
    const searchTerm = searchInput.value.toLowerCase();
    const items = UI.coversGrid.getElementsByClassName("coverItem");

    for (const item of items) {
      const filename = item.dataset.filename.toLowerCase();
      const isHidden = item.dataset.hidden === "true";
      const shouldShow = filename.includes(searchTerm) && (!isHidden || Shelf.showHiddenBooks);
      if (shouldShow) item.classList.remove("u-display-none");
      else item.classList.add("u-display-none");
    }
  },

  render: async function (animateCovers = false) {
    const lastFolderPath = localStorage.getItem(Folder.FOLDER_HANDLE_KEY);
    const pdfLibInitialized = Shelf.Cover.init();
    if (!pdfLibInitialized) {
      UI.Toast.show("PDF library initialization failed.", "error");
      console.error("Shelf.render: PDF library initialization failed. Aborting render.");
      if (UI.coversGrid) UI.coversGrid.innerHTML = "<p>Error: PDF library missing. Cannot display books.</p>";
      if (UI.folderNameDisplay && UI.folderNameDisplay.textContent !== "~error: PDF library missing") {
        UI.folderNameDisplay.textContent = "~error";
      }
      return;
    }

    if (Route.currentView === "bookshelf") {
      Route.currentBookUniqueId = null;
      Book.hasAnnotatedInSession = false;
      Book.isPdfLoadingCancelled = true;

      if (UI.pageLoadProgressElement) UI.pageLoadProgressElement.style.display = "none";
      if (UI.mainAppContainer) UI.mainAppContainer.style.display = "none";
      if (UI.bookshelfContainer) UI.bookshelfContainer.style.display = "flex";
      if (UI.searchContainer) UI.searchContainer.style.display = "flex";
      if (UI.randomPdfButton) UI.randomPdfButton.style.display = "flex";
      if (UI.coversGrid) UI.coversGrid.style.display = "grid";
      if (UI.sortControl) UI.sortControl.style.display = "inline-flex";
      if (UI.backToBookshelfButton) UI.backToBookshelfButton.style.display = "none";
    }

    if (lastFolderPath && DB.instance) {
      try {
        const cachedCovers = await Shelf.getAll(lastFolderPath);
        Shelf.Cover.render(cachedCovers || [], animateCovers);
      } catch (error) {
        UI.Toast.show(`Shelf.render: Error re-rendering bookshelf on return to bookshelf view: ${error}`, "error");
        console.error("Error re-rendering bookshelf on return to bookshelf view:", error);
      }
    } else if (UI.coversGrid) UI.coversGrid.innerHTML = "";
  },

  handleRandomButtonClick: async function () {
    const lastFolderPath = localStorage.getItem(Folder.FOLDER_HANDLE_KEY);
    if (!lastFolderPath) {
      if (UI.folderInputElement) UI.folderInputElement.click();
      return;
    }

    if (Route.currentView === "pdf" && Route.currentBookUniqueId && Book.hasAnnotatedInSession) {
      await DB.updateLastAnnotated(Route.currentBookUniqueId);
    }

    const allCoversInFolder = await Shelf.getAll(lastFolderPath);
    if (!allCoversInFolder || allCoversInFolder.length === 0) {
      if (UI.folderInputElement) UI.folderInputElement.click();
      return;
    }

    const visibleCovers = allCoversInFolder.filter((cover) => !cover.hidden || Shelf.showHiddenBooks);

    if (visibleCovers.length === 0) {
      UI.Toast.show("No visible books found in the current folder.", "info");
      return;
    }

    const randomIndex = Math.floor(Math.random() * visibleCovers.length);
    const randomCoverRecord = visibleCovers[randomIndex];

    if (randomCoverRecord?.uniqueId) {
      const hashPart = Book.url(randomCoverRecord.uniqueId).split("#")[1];
      if (hashPart) window.location.hash = hashPart;
    } else UI.Toast.show("Could not get a unique ID for the random book.", "error");
  },
};

const Stage = {
  SCALE_BY: 1.05,
  konvaStage: null,
  pageLayer: null,
  annotationLayer: null,
  transformer: null,
  selectedScreenshotGroup: null,
  isEraserActive: false,
  pinchLastDist: 0,
  pinchStartScale: 1,

  new: function () {
    if (typeof Konva === "undefined") {
      console.error("Stage.new: Konva is not defined. Please include the Konva library.");
      if (UI.mainAppContainer) {
        UI.mainAppContainer.innerHTML = "<p style='color:red; text-align:center; margin-top: 50px;'>Error: Konva library not loaded. Cannot display content.</p>";
      }
      return false;
    }

    this.konvaStage = new Konva.Stage({
      container: "container",
      width: window.innerWidth,
      height: window.innerHeight,
      draggable: false,
    });

    this.pageLayer = new Konva.Layer();
    this.annotationLayer = new Konva.Layer();

    this.konvaStage.add(this.pageLayer);
    this.konvaStage.add(this.annotationLayer);

    this.transformer = new Konva.Transformer({
      nodes: [],
      keepRatio: true,
      borderEnabled: true,
      borderStroke: "#b98a70",
      borderStrokeWidth: 1,
      anchorStroke: "#b98a70",
      anchorFill: "#ddd",
      anchorSize: 8,
      rotateEnabled: false,
    });
    this.annotationLayer.add(this.transformer);
    return true;
  },

  handleClickTap: function (e) {
    if (e.target === Stage.konvaStage) {
      Stage.transformer.nodes([]);

      if (Stage.selectedScreenshotGroup) {
        Stage.selectedScreenshotGroup.find(".scaleButton").forEach((btn) => btn.visible(false));
        Stage.selectedScreenshotGroup = null;
      }
      Stage.annotationLayer.batchDraw();
    }
  },

  handleTransformerEnd: function (e) {
    const node = Stage.transformer.nodes()[0];
    if (node) {
      const screenshotId = node.id() ? node.id().split("-")[1] : null;
      const newWidth = node.width() * node.scaleX();
      const newHeight = node.height() * node.scaleY();

      node.width(newWidth);
      node.height(newHeight);
      node.scaleX(1);
      node.scaleY(1);

      if (screenshotId) {
        Screenshot.updateDimensions(screenshotId, newWidth, newHeight).catch((err) => console.error("Error updating screenshot dimensions in DB:", err));
      }
    }
    Stage.annotationLayer.batchDraw();
  },

  handleWheel: function (e) {
    if (UI.mainAppContainer && UI.mainAppContainer.style.display === "none") return;

    e.evt.preventDefault();
    const oldScale = Stage.konvaStage.scaleX();
    const pointer = Stage.konvaStage.getPointerPosition();
    if (!pointer) return;

    const mousePointTo = {
      x: (pointer.x - Stage.konvaStage.x()) / oldScale,
      y: (pointer.y - Stage.konvaStage.y()) / oldScale,
    };

    let newScale = oldScale;
    if (e.evt.ctrlKey) {
      let direction = e.evt.deltaY > 0 ? -1 : 1;
      if (direction > 0) newScale = oldScale * Stage.SCALE_BY;
      else newScale = oldScale / Stage.SCALE_BY;
      Stage.konvaStage.scale({ x: newScale, y: newScale });
      const newPos = {
        x: pointer.x - mousePointTo.x * newScale,
        y: pointer.y - mousePointTo.y * newScale,
      };
      Stage.konvaStage.position(newPos);
    } else {
      const newPos = {
        x: Stage.konvaStage.x() - e.evt.deltaX,
        y: Stage.konvaStage.y() - e.evt.deltaY,
      };
      Stage.konvaStage.position(newPos);
    }

    Stage.konvaStage.batchDraw();

    if (Route.currentView === "pdf" && Book.currentLoadedFile && Book.currentLoadedFile.name) {
      Book.View.saveLast(Book.currentLoadedFile.name, Stage.konvaStage);
    }
  },

  handleAnnotationLayerMouseover: function (evt) {
    if (UI.mainAppContainer && UI.mainAppContainer.style.display === "none") return;

    if (Stage.isEraserActive) {
      const shape = evt.target;
      const group = shape.getParent();

      if (group && group.name() === "highlightGroup") {
        const idString = group.id();
        if (idString && idString.startsWith("highlight-")) {
          try {
            const highlightId = parseInt(idString.split("-")[1]);
            if (!isNaN(highlightId)) {
              Highlight.remove(highlightId, Stage.annotationLayer);
            } else console.warn("Eraser: Could not parse highlight ID from group ID:", idString);
          } catch (e) {
            console.error("Eraser: Error parsing highlight ID or removing highlight:", e);
          }
        } else console.warn("Eraser: Highlight group found, but ID format is unexpected:", idString);
      } else if (group && group.name() === "stickyNoteGroup") {
        const noteId = group.id();
        if (noteId) {
          Note.delete(noteId);
        }
      } else if (group && group.name() === "screenshotGroup") {
        const groupId = group.id();
        const screenshotId = groupId.substring(groupId.indexOf("-") + 1);
        console.log("Eraser: Erasing screenshot group:", groupId);
        Screenshot.delete(screenshotId)
          .then((success) => {
            if (success) {
              group.destroy();
              Stage.annotationLayer.batchDraw();
              if (Stage.selectedScreenshotGroup === group) {
                Stage.selectedScreenshotGroup = null;
                Stage.transformer.nodes([]);
              }
            } else console.error("Eraser: Failed to delete screenshot from DB, Konva node not removed.");
          })
          .catch((err) => {
            console.error("Eraser: Error during screenshot DB deletion:", err);
          });
      }
    }
  },

  init: function () {
    if (!this.konvaStage || !this.transformer || !this.annotationLayer) {
      console.error("Stage.init: Critical Konva components (stage, transformer, or annotationLayer) not initialized. Listeners in UI.Gesture.init might fail.");
      return;
    }
  },

  handleWindowResize: function (event) {
    if (UI.mainAppContainer && UI.mainAppContainer.style.display !== "none") {
      if (Stage.konvaStage) {
        Stage.konvaStage.width(window.innerWidth);
        Stage.konvaStage.height(window.innerHeight);
      }
    }
  },

  handleAppTouchstart: function (event) {
    if (!Stage.konvaStage) return;
    if (event.evt.touches.length === 1) Highlight.handleStageStartInteraction(event);
    if (event.evt.touches.length === 2) {
      const touch1 = event.evt.touches[0];
      const touch2 = event.evt.touches[1];
      Stage.pinchLastDist = Helpers.getDistance({ x: touch1.clientX, y: touch1.clientY }, { x: touch2.clientX, y: touch2.clientY });
      Stage.pinchStartScale = Stage.konvaStage.scaleX();
    }
  },

  handleAppTouchmove: function (event) {
    if (!Stage.konvaStage) return;

    if (Highlight.isActive && event.evt.touches.length === 1 && Highlight.currentGroup) {
      Highlight.handleStageMoveInteraction(event);
    } else if (event.evt.touches.length >= 2) {
      if (Highlight.isActive) Highlight.cancel(Stage.konvaStage, Stage.annotationLayer);

      const touch1 = event.evt.touches[0];
      const touch2 = event.evt.touches[1];
      event.evt.preventDefault();
      const p1 = { x: touch1.clientX, y: touch1.clientY };
      const p2 = { x: touch2.clientX, y: touch2.clientY };
      const dist = Helpers.getDistance(p1, p2);
      const center = Helpers.getCenter(p1, p2);

      if (Stage.pinchLastDist === 0) Stage.pinchLastDist = dist;

      const scaleRatio = Stage.pinchLastDist > 0 ? dist / Stage.pinchLastDist : 1;
      const newScale = Stage.pinchStartScale * scaleRatio;

      const pointerRelativeToStage = {
        x: (center.x - Stage.konvaStage.x()) / Stage.konvaStage.scaleX(),
        y: (center.y - Stage.konvaStage.y()) / Stage.konvaStage.scaleX(),
      };

      Stage.konvaStage.scale({ x: newScale, y: newScale });

      const newPos = {
        x: center.x - pointerRelativeToStage.x * newScale,
        y: center.y - pointerRelativeToStage.y * newScale,
      };
      Stage.konvaStage.position(newPos);
      Stage.konvaStage.batchDraw();
    }
  },

  handleAppTouchend: function (event) {
    if (!Stage.konvaStage) return;

    Highlight.handleTouchEndWindow(event);

    if (event.evt.touches.length < 2) {
      Stage.pinchLastDist = 0;
      Stage.pinchStartScale = Stage.konvaStage.scaleX();

      if (Route.currentView === "pdf" && Book.currentLoadedFile && Book.currentLoadedFile.name) {
        Book.View.saveLast(Book.currentLoadedFile.name, Stage.konvaStage);
      }
    }
  },

  zoomIn: function (pointerPosition) {
    if (!Stage.konvaStage || !pointerPosition) return;
    const oldScale = Stage.konvaStage.scaleX();
    const doubleTapZoomFactor = 1.5;
    const newScale = oldScale * doubleTapZoomFactor;
    const pointTo = { x: (pointerPosition.x - Stage.konvaStage.x()) / oldScale, y: (pointerPosition.y - Stage.konvaStage.y()) / oldScale };
    Stage.konvaStage.scale({ x: newScale, y: newScale });
    const newPos = { x: pointerPosition.x - pointTo.x * newScale, y: pointerPosition.y - pointTo.y * newScale };
    Stage.konvaStage.position(newPos);
    Stage.konvaStage.batchDraw();
    if (Route.currentView === "pdf" && Book.currentLoadedFile && Book.currentLoadedFile.name) {
      setTimeout(() => Book.View.saveLast(Book.currentLoadedFile.name, Stage.konvaStage), 0);
    }
  },

  zoomOut: function (pointerPosition) {
    if (!Stage.konvaStage || !pointerPosition) return;
    const oldScale = Stage.konvaStage.scaleX();
    const doubleTapZoomFactor = 1.5;
    const newScale = oldScale / doubleTapZoomFactor;
    const pointTo = { x: (pointerPosition.x - Stage.konvaStage.x()) / oldScale, y: (pointerPosition.y - Stage.konvaStage.y()) / oldScale };
    Stage.konvaStage.scale({ x: newScale, y: newScale });
    const newPos = { x: pointerPosition.x - pointTo.x * newScale, y: pointerPosition.y - pointTo.y * newScale };
    Stage.konvaStage.position(newPos);
    Stage.konvaStage.batchDraw();
    if (Route.currentView === "pdf" && Book.currentLoadedFile && Book.currentLoadedFile.name) {
      setTimeout(() => Book.View.saveLast(Book.currentLoadedFile.name, Stage.konvaStage), 0);
    }
  },
};

const Book = {
  BASE_PATH: "index.html",
  VIEW_HASH_PREFIX: "#/pdf/",
  RENDER_SCALE: 2.5,
  PAGE_PADDING: 50,
  HORIZONTAL_PAGE_PADDING: 200,
  VERTICAL_PAGE_PADDING: 100,
  COLUMNS: 10,

  currentStickyNoteStorageKey: null,
  currentHighlightStorageKey: null,
  currentLoadedFile: null,
  isPdfLoadingCancelled: false,
  hasAnnotatedInSession: false,

  id: function (hash) {
    return Helpers.getUniqueIdFromUrl(hash);
  },

  url: function (uniqueId) {
    return `${this.BASE_PATH}${this.VIEW_HASH_PREFIX}${uniqueId}`;
  },

  View: {
    saveLast: function (pdfName, stageInstance) {
      if (!stageInstance) {
        console.error("Book.View.saveLast: stageInstance is required.");
        return;
      }
      if (!pdfName) {
        console.error("Book.View.saveLast: pdfName is required.");
        return;
      }
      const key = DB.getLastViewStorageKey(pdfName);
      const scale = stageInstance.scaleX();
      const pos = stageInstance.position();
      try {
        localStorage.setItem(key, JSON.stringify({ scale, pos }));
      } catch (e) {
        console.error("Book.View.saveLast: Error saving to localStorage", e);
      }
    },

    load: function (pdfName) {
      if (!pdfName) {
        console.error("Book.View.load: pdfName is required.");
        return null;
      }
      const key = DB.getLastViewStorageKey(pdfName);
      const data = localStorage.getItem(key);
      if (!data) return null;
      try {
        const parsed = JSON.parse(data);
        return parsed;
      } catch (e) {
        console.error("Book.View.load: Error parsing data from localStorage", e);
        return null;
      }
    },
  },

  _init: function (file, uniqueId) {
    this.currentLoadedFile = file;
    Route.currentView = "pdf";
    Route.currentBookUniqueId = uniqueId;
    this.hasAnnotatedInSession = false;
    this.isPdfLoadingCancelled = false;
    this.currentStickyNoteStorageKey = DB.getLocalStorageKey(file.name);
    this.currentHighlightStorageKey = DB.getHighlightStorageKey(file.name);
  },

  _prepare: function () {
    if (UI.pageLoadProgressElement && UI.pageLoadProgressText) {
      UI.pageLoadProgressElement.classList.remove("completed");
      UI.pageLoadProgressElement.style.opacity = "1";
      UI.pageLoadProgressText.textContent = "0%";
      UI.pageLoadProgressElement.style.display = "flex";
    }

    if (UI.bookshelfContainer) UI.bookshelfContainer.style.display = "none";
    if (UI.mainAppContainer) UI.mainAppContainer.style.display = "block";
    if (Stage.konvaStage) Stage.konvaStage.container().style.cursor = "crosshair";
    if (UI.backToBookshelfButton) {
      UI.backToBookshelfButton.style.setProperty("display", "flex", "important");
    }

    Stage.pageLayer.destroyChildren();
    Stage.annotationLayer.destroyChildren();
    Stage.annotationLayer.add(Stage.transformer);

    if (window.hideProgressTimeout) {
      clearTimeout(window.hideProgressTimeout);
      window.hideProgressTimeout = null;
    }

    if (this.currentLoadedFile && this.currentLoadedFile.name && Stage.konvaStage) {
      const lastView = this.View.load(this.currentLoadedFile.name);
      if (lastView && typeof lastView.scale === "number" && lastView.pos && typeof lastView.pos.x === "number" && typeof lastView.pos.y === "number") {
        Stage.konvaStage.scale({ x: lastView.scale, y: lastView.scale });
        Stage.konvaStage.position(lastView.pos);
      } else {
        Stage.konvaStage.position({ x: 0, y: 0 });
        Stage.konvaStage.scale({ x: 1, y: 1 });
      }
    }

    if (UI.progressBar) UI.progressBar.style.width = "0%";
    if (UI.progressBarContainer) UI.progressBarContainer.style.display = "block";
  },

  _annotate: async function (uniqueId) {
    if (this.isPdfLoadingCancelled) return;

    Highlight.storageKey = this.currentHighlightStorageKey;
    Highlight.load(Stage.annotationLayer);

    Note.storageKey = this.currentStickyNoteStorageKey;
    Note.load(Stage.konvaStage);

    const screenshots = await Screenshot.load(uniqueId);
    screenshots.forEach((record) => Screenshot.render(record));
  },

  _renderPage: async function (page, pageNum, totalPages) {
    if (this.isPdfLoadingCancelled) return Promise.reject("cancelled");

    try {
      const viewport = page.getViewport({ scale: Book.RENDER_SCALE });
      const displayWidth = viewport.width / Book.RENDER_SCALE;
      const displayHeight = viewport.height / Book.RENDER_SCALE;
      const zeroBasedPageNum = pageNum - 1;
      const col = zeroBasedPageNum % Book.COLUMNS;
      const row = Math.floor(zeroBasedPageNum / Book.COLUMNS);
      const posX = Book.PAGE_PADDING + col * (displayWidth + Book.HORIZONTAL_PAGE_PADDING);
      const posY = Book.PAGE_PADDING + row * (displayHeight + Book.VERTICAL_PAGE_PADDING);

      const progressPercent = Math.round((pageNum / totalPages) * 100);
      if (UI.progressBar) UI.progressBar.style.width = `${Math.min(99, progressPercent)}%`;
      if (UI.pageLoadProgressText) UI.pageLoadProgressText.textContent = `${progressPercent}%`;

      const canvas = document.createElement("canvas");
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const context = canvas.getContext("2d");
      const renderContext = { canvasContext: context, viewport: viewport };
      await page.render(renderContext).promise;

      return new Promise((resolve, reject) => {
        if (this.isPdfLoadingCancelled) {
          reject("cancelled_during_render");
          return;
        }
        const pageImage = new Image();
        pageImage.onload = () => {
          if (this.isPdfLoadingCancelled) {
            reject("cancelled_after_image_load");
            return;
          }
          const konvaImage = new Konva.Image({
            image: pageImage,
            x: posX,
            y: posY,
            width: displayWidth,
            height: displayHeight,
            cornerRadius: 2,
            shadowColor: "black",
            shadowBlur: 8,
            shadowOffsetX: 2,
            shadowOffsetY: 2,
            shadowOpacity: 0.15,
          });
          Stage.pageLayer.add(konvaImage);
          resolve();
        };
        pageImage.onerror = (err) => {
          console.error(`Book._renderPage: Error loading page ${pageNum} image into Image object:`, err);
          reject(err);
        };
        pageImage.src = canvas.toDataURL();
      });
    } catch (pageError) {
      console.error(`Book._renderPage: Error processing page ${pageNum}:`, pageError);
      return Promise.reject(pageError);
    }
  },

  _renderFile: async function (pdfDoc, uniqueId) {
    if (this.isPdfLoadingCancelled) return;
    let loadedPageCount = 0;
    const totalPages = pdfDoc.numPages;

    if (UI.progressBar) UI.progressBar.style.width = "5%";

    await this._annotate(uniqueId);

    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
      if (this.isPdfLoadingCancelled) break;
      try {
        const page = await pdfDoc.getPage(pageNum);
        await this._renderPage(page, pageNum, totalPages);
        loadedPageCount++;
        Stage.pageLayer.batchDraw();
      } catch (error) {
        if (error === "cancelled" || error === "cancelled_during_render" || error === "cancelled_after_image_load") {
          break;
        }
        console.error(`Book._renderFile: Error rendering page ${pageNum}:`, error);
        loadedPageCount++;
      }
    }

    if (loadedPageCount === totalPages && !this.isPdfLoadingCancelled) {
      if (UI.progressBar) UI.progressBar.style.width = "100%";
      if (UI.pageLoadProgressElement) {
        if (UI.pageLoadProgressText) UI.pageLoadProgressText.textContent = "100%";
        UI.pageLoadProgressElement.classList.add("completed");
      }
    }

    window.hideProgressTimeout = setTimeout(() => {
      if (UI.progressBarContainer) UI.progressBarContainer.style.display = "none";
      if (UI.progressBar) UI.progressBar.style.width = "0%";
      if (UI.pageLoadProgressElement) UI.pageLoadProgressElement.style.display = "none";
    }, 1000);

    if (this.isPdfLoadingCancelled) {
      if (UI.progressBarContainer) UI.progressBarContainer.style.display = "none";
      if (UI.progressBar) UI.progressBar.style.width = "0%";
      if (UI.pageLoadProgressElement) UI.pageLoadProgressElement.style.display = "none";
      if (window.hideProgressTimeout) clearTimeout(window.hideProgressTimeout);
    }
  },

  _handleLoadError: function (file, reason) {
    console.error(`Book._handleLoadError: Failed to load PDF document ${file.name}:`, reason);
    if (!this.isPdfLoadingCancelled) UI.Toast.show(`Failed to load PDF: ${file.name}. Error: ${reason.message || reason}`, "error");
    if (UI.pageLoadProgressElement) UI.pageLoadProgressElement.style.display = "none";
    if (window.hideProgressTimeout) clearTimeout(window.hideProgressTimeout);
    if (UI.progressBarContainer) UI.progressBarContainer.style.display = "none";
    if (UI.progressBar) UI.progressBar.style.width = "0%";
    Route._toBookshelf();
  },

  _finalize: function () {
    if (Stage.konvaStage) Stage.konvaStage.batchDraw();

    if (UI.pageLoadProgressElement && !UI.pageLoadProgressElement.classList.contains("completed")) {
      UI.pageLoadProgressElement.style.display = "none";
    }
  },

  load: async function (file, uniqueId) {
    if (!file || !uniqueId) {
      console.error("Book.load: file and uniqueId are required.");
      Route._toBookshelf();
      return;
    }

    if (!Stage.konvaStage || !Stage.pageLayer || !Stage.annotationLayer) {
      console.error("Book.load: Konva Stage or layers not initialized. Aborting.");
      UI.Toast.show("Error: Display components not ready. Please try reloading.", "error");
      Route._toBookshelf();
      return;
    }

    this._init(file, uniqueId);
    this._prepare();

    const fileReader = new FileReader();

    fileReader.onload = async () => {
      const typedarray = new Uint8Array(fileReader.result);
      let pdfDoc = null;
      try {
        if (typeof pdfjsLib === "undefined" || !pdfjsLib.getDocument) {
          console.error("Book.load: pdfjsLib is not defined or getDocument is missing.");
          UI.Toast.show("Error: PDF library not fully loaded. Please try again.", "error");
          this._handleLoadError(file, "PDF library missing");
          return;
        }
        const loadingTask = pdfjsLib.getDocument(typedarray);
        pdfDoc = await loadingTask.promise;

        await this._renderFile(pdfDoc, uniqueId);
      } catch (reason) {
        this._handleLoadError(file, reason);
      } finally {
        this._finalize();
        if (pdfDoc) {
          try {
            await pdfDoc.destroy();
          } catch (destroyError) {
            console.error("Book.load (finally): Error destroying pdfDoc: ", destroyError);
          }
        }
      }
    };

    fileReader.onerror = () => {
      this._handleLoadError(file, "FileReader error");
    };

    fileReader.readAsArrayBuffer(file);
  },

  handlePageHide: function (event) {
    if (Route.currentView === "pdf" && Route.currentBookUniqueId && Book.hasAnnotatedInSession) {
      DB.updateLastAnnotated(Route.currentBookUniqueId);
    }
  },
};

const Highlight = {
  COLOR: "yellow",
  OPACITY: 0.1,
  UNDERLINE_COLOR: "#b98a70",
  UNDERLINE_HEIGHT: 1.5,
  MIN_DIMENSION: 5,
  isActive: false,
  startX: null,
  startY: null,
  currentGroup: null,
  savedItems: [],
  storageKey: null,

  pull: function () {
    if (!this.storageKey) {
      this.savedItems = [];
      return;
    }
    try {
      const storedData = localStorage.getItem(this.storageKey);
      this.savedItems = storedData ? JSON.parse(storedData) : [];
    } catch (e) {
      console.error("Highlight.load: Error parsing highlights from localStorage", e);
      this.savedItems = [];
    }
  },

  save: function () {
    if (!this.storageKey) return;
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(this.savedItems));
    } catch (e) {
      if (e.name === "QuotaExceededError") UI.Toast.show("Could not save highlights. Local storage might be full.", "error");
      console.error("Highlight.save: Error saving highlights to localStorage", e);
    }
  },

  render: function (highlightData, layer) {
    if (!layer) {
      console.error("Highlight.render: Konva layer is required.");
      return null;
    }

    const group = new Konva.Group({
      x: highlightData.x,
      y: highlightData.y,
      width: highlightData.rectWidth,
      height: highlightData.rectHeight,
      draggable: false,
      listening: true,
      id: `highlight-${highlightData.id}`,
      name: "highlightGroup",
    });

    const highlightRect = new Konva.Rect({
      x: highlightData.rectX,
      y: highlightData.rectY,
      width: highlightData.rectWidth,
      height: highlightData.rectHeight,
      fill: this.COLOR,
      opacity: this.OPACITY,
    });

    const underline = new Konva.Line({
      points: highlightData.underlinePoints,
      stroke: this.UNDERLINE_COLOR,
      strokeWidth: this.UNDERLINE_HEIGHT,
    });

    group.add(highlightRect);
    group.add(underline);
    layer.add(group);
    return group;
  },

  load: function (layer) {
    if (!layer) {
      console.error("Highlight.load: Konva layer is required.");
      return;
    }
    this.pull();
    layer.find(".highlightGroup").forEach((group) => group.destroy());
    this.savedItems.forEach((highlight) => this.render(highlight, layer));
    layer.batchDraw();
  },

  start: function (startPosView, stage, layer) {
    if (!startPosView || this.isActive || Note.isEditing || Stage.isEraserActive || !Stage.konvaStage) {
      return false;
    }
    if (!stage || !layer) {
      console.error("Highlight.start: Stage and layer are required.");
      return false;
    }

    this.isActive = true;

    const startPosStage = Helpers.getRelativePointerPosition(stage);
    if (!startPosStage) {
      console.warn("Highlight.start: Could not get stage pointer position.");
      this.isActive = false;
      return false;
    }

    this.startX = startPosStage.x;
    this.startY = startPosStage.y + 1 / stage.scaleY();

    this.currentGroup = new Konva.Group({ x: this.startX, y: this.startY, listening: false });
    const highlightRect = new Konva.Rect({ x: 0, y: 0, width: 0, height: 0, fill: this.COLOR, opacity: this.OPACITY });
    const underline = new Konva.Line({ points: [0, 0, 0, 0], stroke: this.UNDERLINE_COLOR, strokeWidth: this.UNDERLINE_HEIGHT });

    this.currentGroup.add(highlightRect);
    this.currentGroup.add(underline);
    layer.add(this.currentGroup);
    layer.batchDraw();
    return true;
  },

  _draw: function (currentPosView, stage, layer) {
    if (!this.isActive || !this.currentGroup || !currentPosView || !stage || !layer) return;

    const currentPosStage = Helpers.getRelativePointerPosition(stage, currentPosView);
    if (!currentPosStage) {
      console.warn("Highlight._draw: Could not convert viewport pointer to stage pointer.");
      return;
    }

    const width = currentPosStage.x - this.startX;
    const height = currentPosStage.y - this.startY;

    const highlightRect = this.currentGroup.findOne("Rect");
    const underline = this.currentGroup.findOne("Line");

    if (!highlightRect || !underline) return;

    highlightRect.x(width < 0 ? width : 0);
    highlightRect.y(height < 0 ? height : 0);
    highlightRect.width(Math.abs(width));
    highlightRect.height(Math.abs(height));

    const relativeUnderlineX1 = width < 0 ? width : 0;
    const relativeUnderlineX2 = width < 0 ? 0 : width;
    underline.points([relativeUnderlineX1, 0, relativeUnderlineX2, 0]);

    layer.batchDraw();
  },

  finish: function (stage, layer) {
    if (!this.isActive || !this.currentGroup) return;
    this.isActive = false;

    if (stage) {
      stage.off("mousedown.highlighting touchstart.highlighting");
    }

    const highlightRect = this.currentGroup.findOne("Rect");
    const underline = this.currentGroup.findOne("Line");

    if (!highlightRect || !underline || highlightRect.width() < this.MIN_DIMENSION || highlightRect.height() < this.MIN_DIMENSION) {
      this.currentGroup.destroy();
    } else {
      this.currentGroup.listening(true);
      const highlightId = Date.now();
      const newHighlightData = {
        id: highlightId,
        x: this.currentGroup.x(),
        y: this.currentGroup.y(),
        rectX: highlightRect.x(),
        rectY: highlightRect.y(),
        rectWidth: highlightRect.width(),
        rectHeight: highlightRect.height(),
        underlinePoints: underline.points(),
      };
      this.savedItems.push(newHighlightData);
      this.save();
      this.currentGroup.id(`highlight-${highlightId}`);
      this.currentGroup.name("highlightGroup");
      Book.hasAnnotatedInSession = true;
    }
    this.currentGroup = null;
    if (layer) layer.batchDraw();
  },

  cancel: function (stage, layer) {
    if (this.isActive && this.currentGroup) {
      this.currentGroup.destroy();
      if (layer) layer.batchDraw();
    }
    if (stage) stage.off("mousedown.highlighting touchstart.highlighting");
    this.currentGroup = null;
    this.isActive = false;
  },

  remove: function (highlightId, layer) {
    this.savedItems = this.savedItems.filter((h) => h.id !== highlightId);
    this.save();
    const groupToRemove = layer.findOne(`#highlight-${highlightId}`);
    if (groupToRemove) {
      groupToRemove.destroy();
      layer.batchDraw();
    } else {
      console.warn("Highlight.remove: Konva group not found for ID:", highlightId);
    }
  },

  handleMouseUpWindow: function (event) {
    if (UI.mainAppContainer && UI.mainAppContainer.style.display === "none") return;
    if (event.button !== 0) return;
    if (Highlight.isActive) Highlight.finish(Stage.konvaStage, Stage.annotationLayer);
  },

  handleTouchEndWindow: function (event) {
    if (UI.mainAppContainer && UI.mainAppContainer.style.display === "none") return;
    if (Highlight.isActive) {
      if (event.touches.length === 0 && event.changedTouches.length === 1) {
        Highlight.finish(Stage.konvaStage, Stage.annotationLayer);
      } else if (Highlight.currentGroup) {
        Highlight.cancel(Stage.konvaStage, Stage.annotationLayer);
      }
    }
  },

  handleStageMoveInteraction: function (event) {
    if (UI.mainAppContainer && UI.mainAppContainer.style.display === "none") return;
    if (Highlight.isActive) {
      const pointerPosView = Stage.konvaStage.getPointerPosition();
      if (pointerPosView) {
        Highlight._draw(pointerPosView, Stage.konvaStage, Stage.annotationLayer);
      }
    }
  },

  handleStageStartInteraction: function (event) {
    if (Highlight.isActive || Note.isEditing || Stage.isEraserActive || !Stage.konvaStage) return;

    if (event.evt.type === "mousedown" && event.evt.button !== 0) return;

    const targetShape = event.target;
    if (targetShape && targetShape !== Stage.konvaStage) {
      let currentShape = targetShape;
      while (currentShape && currentShape !== Stage.konvaStage) {
        if (currentShape.draggable && currentShape.draggable()) {
          return;
        }
        currentShape = currentShape.getParent();
      }
    }

    const pointerPosView = Stage.konvaStage.getPointerPosition();
    if (pointerPosView) {
      const started = Highlight.start(pointerPosView, Stage.konvaStage, Stage.annotationLayer);
      if (started) {
        Stage.konvaStage.on("mousedown.highlighting touchstart.highlighting", Helpers.preventClickPropagation);
      }
    }
  },
};

const Note = {
  FILL: "#FDE19D",
  SHADOW_COLOR: "rgba(0, 0, 0, 0.2)",
  PADDING: 10,
  FONT_SIZE: 10,
  FONT_FAMILY: "'SF Compact Rounded', sans-serif",
  CORNER_RADIUS: 1,
  LINE_HEIGHT: 1.5,
  ICON_SIZE: 20,
  STICKY_NOTE_WIDTH: 150,
  STICKY_NOTE_MIN_HEIGHT: 100,
  storageKey: null,
  counter: 0,
  isEditing: false,
  currentlyEditingId: null,
  currentNewNotePosition: null,

  render: (stageKonva, noteData) => {
    const group = new Konva.Group({
      x: noteData.x,
      y: noteData.y,
      draggable: true,
      id: noteData.id,
      name: "stickyNoteGroup",
      width: Note.STICKY_NOTE_WIDTH,
    });

    const noteText = new Konva.Text({
      x: 0,
      y: 0,
      text: noteData.text,
      fontSize: Note.FONT_SIZE,
      fontFamily: Note.FONT_FAMILY,
      fill: "#333",
      padding: Note.PADDING,
      width: Note.STICKY_NOTE_WIDTH,
      lineHeight: Note.LINE_HEIGHT,
      align: "left",
      verticalAlign: "top",
      listening: false,
    });

    const calculatedHeight = noteText.height();
    const finalHeight = Math.max(calculatedHeight, Note.STICKY_NOTE_MIN_HEIGHT);
    group.height(finalHeight);

    const backgroundRect = new Konva.Rect({
      width: Note.STICKY_NOTE_WIDTH,
      height: finalHeight,
      fill: Note.FILL,
      shadowColor: Note.SHADOW_COLOR,
      shadowBlur: 10,
      shadowOffset: { x: 2, y: 3 },
      shadowOpacity: 0.3,
      cornerRadius: Note.CORNER_RADIUS,
    });

    group.add(backgroundRect);
    group.add(noteText);

    group.on("dblclick dbltap", (event) => {
      if (event.evt) {
        event.evt.preventDefault();
        event.evt.stopPropagation();
      }
      Note.edit(group, stageKonva);
    });

    group.on("dragend", () => Note.updatePosition(noteData.id, group.x(), group.y()));
    group.on("mouseenter", () => (stageKonva.container().style.cursor = "pointer"));
    group.on("mouseleave", () => (stageKonva.container().style.cursor = Stage.isEraserActive ? "default" : "crosshair"));

    group.on("mouseover", function () {
      if (Stage.isEraserActive) {
        const noteId = this.id();
        Note.delete(noteId);
      }
    });

    Stage.annotationLayer.add(group);
    return group;
  },

  edit: (konvaGroup, stageKonva, isNew = false, newNoteStagePosition = null) => {
    if (isNew) {
      if (!newNoteStagePosition) {
        console.error("Note.edit called for new note but no newNoteStagePosition provided.");
        return;
      }
      Note.isEditing = true;
      Note.currentlyEditingId = null;
      Note.currentNewNotePosition = newNoteStagePosition;

      UI.stickyNoteTextarea.value = "";
      UI.stickyNoteTextarea.dataset.noteId = "";

      const viewportPosition = stageKonva.getAbsoluteTransform().point(newNoteStagePosition);
      const containerRect = stageKonva.container().getBoundingClientRect();

      UI.stickyNoteElement.style.left = `${containerRect.left + viewportPosition.x - Note.STICKY_NOTE_WIDTH / 2}px`;
      UI.stickyNoteElement.style.top = `${containerRect.top + viewportPosition.y - Note.STICKY_NOTE_MIN_HEIGHT / 2}px`;
    } else {
      if (!konvaGroup) {
        console.error("Note.edit called for existing note but no konvaGroup provided.");
        return;
      }
      const noteId = konvaGroup.id();
      const notes = JSON.parse(localStorage.getItem(Note.storageKey) || "[]");
      const noteData = notes.find((n) => n.id === noteId);

      if (!noteData) {
        console.error("Cannot edit note, data not found for ID:", noteId);
        return;
      }

      Note.isEditing = true;
      Note.currentlyEditingId = noteId;
      UI.stickyNoteTextarea.value = noteData.text || "";
      UI.stickyNoteTextarea.dataset.noteId = noteId;

      konvaGroup.visible(false);
      Stage.annotationLayer.batchDraw();

      const groupAbsPos = konvaGroup.getAbsolutePosition();
      const containerRect = stageKonva.container().getBoundingClientRect();
      UI.stickyNoteElement.style.left = `${containerRect.left + groupAbsPos.x}px`;
      UI.stickyNoteElement.style.top = `${containerRect.top + groupAbsPos.y}px`;
    }

    UI.stickyNoteElement.style.width = `${Note.STICKY_NOTE_WIDTH}px`;
    UI.stickyNoteElement.style.display = "block";
    Note.updateSize();
    UI.stickyNoteTextarea.focus();
    UI.stickyNoteTextarea.scrollTop = 0;
  },

  load: (stageKonva) => {
    const notesJson = localStorage.getItem(Note.storageKey);
    const notes = notesJson ? JSON.parse(notesJson) : [];
    Stage.annotationLayer.find(".stickyNoteGroup").forEach((group) => group.destroy());
    notes.forEach((noteData) => Note.render(stageKonva, noteData));
    Stage.annotationLayer.draw();
  },

  add: (stageKonva, position) => {
    Note.edit(null, stageKonva, true, position);
  },

  save: () => {
    const notesToSave = [];
    Stage.annotationLayer.find(".stickyNoteGroup").forEach((group) => {
      if (group.id().startsWith("note_")) {
        const konvaText = group.findOne("Text");
        const noteData = {
          id: group.id(),
          x: group.x(),
          y: group.y(),
          text: konvaText ? konvaText.text() : "",
        };
        notesToSave.push(noteData);
      }
    });
    localStorage.setItem(Note.storageKey, JSON.stringify(notesToSave));
    console.log(`Saved ${notesToSave.length} notes to ${Note.storageKey}`);
  },

  delete: (noteID) => {
    const group = Stage.annotationLayer.findOne(`#${noteID}`);
    if (group) {
      group.destroy();
    }
    const notesJson = localStorage.getItem(Note.storageKey);
    let notes = notesJson ? JSON.parse(notesJson) : [];
    notes = notes.filter((n) => n.id !== noteID);
    localStorage.setItem(Note.storageKey, JSON.stringify(notes));

    Stage.annotationLayer.draw();

    if (Note.currentlyEditingId === noteID) {
      UI.stickyNoteTextarea.style.display = "none";
      UI.stickyNoteTextarea.value = "";
      UI.stickyNoteTextarea.removeAttribute("data-note-id");
      Note.isEditing = false;
      Note.currentlyEditingId = null;
    }
  },

  updateText: (noteID, text) => {
    const notesJson = localStorage.getItem(Note.storageKey);
    let notes = notesJson ? JSON.parse(notesJson) : [];
    const noteIndex = notes.findIndex((n) => n.id === noteID);
    if (noteIndex > -1) {
      notes[noteIndex].text = text;
      localStorage.setItem(Note.storageKey, JSON.stringify(notes));
      console.log(`Updated text for note: ${noteID}`);
    }
  },

  updatePosition: (noteID, x, y) => {
    const notesJson = localStorage.getItem(Note.storageKey);
    let notes = notesJson ? JSON.parse(notesJson) : [];
    const noteIndex = notes.findIndex((n) => n.id === noteID);
    if (noteIndex > -1) {
      notes[noteIndex].x = x;
      notes[noteIndex].y = y;
      localStorage.setItem(Note.storageKey, JSON.stringify(notes));
    }
  },

  updateSize: () => {
    if (!UI.stickyNoteTextarea || !UI.stickyNoteElement) return;
    UI.stickyNoteTextarea.style.height = "auto";
    const scrollHeight = UI.stickyNoteTextarea.scrollHeight;
    const desiredContainerHeight = scrollHeight;
    const finalContainerHeight = Math.max(Note.STICKY_NOTE_MIN_HEIGHT, desiredContainerHeight);
    UI.stickyNoteElement.style.height = `${finalContainerHeight}px`;
    UI.stickyNoteTextarea.style.height = "100%";
  },

  handleEditorBlur: function (event) {
    if (!Note.isEditing) return;

    const textContent = UI.stickyNoteTextarea.value;
    const existingNoteId = Note.currentlyEditingId;
    const newNotePosition = Note.currentNewNotePosition;

    UI.stickyNoteElement.style.display = "none";
    UI.stickyNoteTextarea.value = "";
    UI.stickyNoteTextarea.removeAttribute("data-note-id");
    Note.isEditing = false;
    Note.currentlyEditingId = null;
    Note.currentNewNotePosition = null;

    if (existingNoteId) {
      const konvaGroupToUpdate = Stage.annotationLayer.findOne(`#${existingNoteId}`);
      if (textContent.trim() === "") {
        if (konvaGroupToUpdate) Note.delete(existingNoteId);
        else {
          const notes = JSON.parse(localStorage.getItem(Note.storageKey) || "[]");
          const updatedNotes = notes.filter((n) => n.id !== existingNoteId);
          localStorage.setItem(Note.storageKey, JSON.stringify(updatedNotes));
        }
      } else if (konvaGroupToUpdate) {
        Note.updateText(existingNoteId, textContent);
        Book.hasAnnotatedInSession = true;

        const konvaText = konvaGroupToUpdate.findOne("Text");
        const konvaRect = konvaGroupToUpdate.findOne("Rect");

        if (konvaText && konvaRect) {
          konvaText.text(textContent);
          const calculatedHeight = konvaText.height();
          const finalHeight = Math.max(calculatedHeight, Note.STICKY_NOTE_MIN_HEIGHT);
          konvaRect.height(finalHeight);
          konvaGroupToUpdate.height(finalHeight);
          konvaGroupToUpdate.visible(true);
        } else Note.load(Stage.konvaStage);
        Stage.annotationLayer.batchDraw();
      } else if (!konvaGroupToUpdate && textContent.trim() !== "") {
        const notes = JSON.parse(localStorage.getItem(Note.storageKey) || "[]");
        const originalNoteData = notes.find((n) => n.id === existingNoteId);
        if (originalNoteData) {
          const recreatedNoteData = { ...originalNoteData, text: textContent };
          Note.updateText(existingNoteId, textContent);
          Note.render(Stage.konvaStage, recreatedNoteData);
          Book.hasAnnotatedInSession = true;
          Stage.annotationLayer.batchDraw();
        }
      }
    } else if (newNotePosition) {
      if (textContent.trim() !== "") {
        const newNoteId = `note_${Date.now()}`;
        const newNoteData = {
          id: newNoteId,
          x: newNotePosition.x - Note.STICKY_NOTE_WIDTH / 2,
          y: newNotePosition.y - Note.STICKY_NOTE_MIN_HEIGHT / 2,
          text: textContent,
        };
        const notes = JSON.parse(localStorage.getItem(Note.storageKey) || "[]");
        notes.push(newNoteData);
        localStorage.setItem(Note.storageKey, JSON.stringify(notes));
        Note.render(Stage.konvaStage, newNoteData);
        Book.hasAnnotatedInSession = true;
        Stage.annotationLayer.batchDraw();
      } else console.log("Blur: New note editor was empty, no note created.");
    }
  },
};

const Screenshot = {
  render: function (screenshotRecord) {
    if (!screenshotRecord || !screenshotRecord.blob || !screenshotRecord.id) {
      console.error("Invalid screenshot record passed to Screenshot.render:", screenshotRecord);
      return;
    }

    const { id, x, y, width, height, blob } = screenshotRecord;

    const imageUrl = URL.createObjectURL(blob);
    const imageObj = new Image();
    imageObj.onload = () => {
      const konvaImage = new Konva.Image({
        x: 0,
        y: 0,
        image: imageObj,
        width: width,
        height: height,
        id: `screenshot-${id}`,
        name: "screenshotImage",
        shadowColor: Note.SHADOW_COLOR,
        shadowBlur: 10,
        shadowOffset: { x: 2, y: 3 },
        shadowOpacity: 0.3,
      });

      const { scaleUpButton, scaleDownButton } = Screenshot._renderResizeHandles(konvaImage, id);
      Screenshot._renderGroup(screenshotRecord, konvaImage, scaleUpButton, scaleDownButton);

      Stage.annotationLayer.batchDraw();
      URL.revokeObjectURL(imageUrl);
    };
    imageObj.onerror = () => {
      console.error("Screenshot.render: Failed to load image for screenshot ID:", id);
      URL.revokeObjectURL(imageUrl);
      UI.Toast.show("Error loading screenshot", "error");
    };
    imageObj.src = imageUrl;
  },

  _renderResizeHandles: function (konvaImage, id) {
    const SCALE_FACTOR = 1.1;
    const buttonSize = 16;
    const buttonMargin = 2;

    const scaleUpButton = new Konva.Label({
      x: buttonMargin,
      y: buttonMargin,
      opacity: 0.85,
      visible: false,
      name: "scaleButton",
    });
    scaleUpButton.add(new Konva.Tag({ fill: "#ddd", cornerRadius: 2 }));
    scaleUpButton.add(new Konva.Text({ text: "▲", fontSize: 10, fill: "#333", padding: 3, width: buttonSize, height: buttonSize, align: "center", verticalAlign: "middle" }));

    const scaleDownButton = new Konva.Label({
      x: buttonMargin,
      y: buttonMargin + buttonSize + buttonMargin,
      opacity: 0.85,
      visible: false,
      name: "scaleButton",
    });
    scaleDownButton.add(new Konva.Tag({ fill: "#ddd", cornerRadius: 2 }));
    scaleDownButton.add(new Konva.Text({ text: "▼", fontSize: 10, fill: "#333", padding: 3, width: buttonSize, height: buttonSize, align: "center", verticalAlign: "middle" }));

    const stopPropagationOnPress = (e) => {
      e.evt.preventDefault();
      e.evt.stopImmediatePropagation();
    };
    scaleUpButton.on("mousedown touchstart", stopPropagationOnPress);
    scaleDownButton.on("mousedown touchstart", stopPropagationOnPress);

    scaleUpButton.on("click tap", (e) => {
      const currentWidth = konvaImage.width();
      const currentHeight = konvaImage.height();
      const newWidth = currentWidth * SCALE_FACTOR;
      const newHeight = currentHeight * SCALE_FACTOR;

      konvaImage.width(newWidth);
      konvaImage.height(newHeight);
      Stage.annotationLayer.batchDraw();
      Screenshot.updateDimensions(id, newWidth, newHeight).catch((err) => console.error("DB Error scaling up:", err));
    });

    scaleDownButton.on("click tap", (e) => {
      const currentWidth = konvaImage.width();
      const currentHeight = konvaImage.height();
      const newWidth = currentWidth / SCALE_FACTOR;
      const newHeight = currentHeight / SCALE_FACTOR;

      konvaImage.width(newWidth);
      konvaImage.height(newHeight);
      Stage.annotationLayer.batchDraw();
      Screenshot.updateDimensions(id, newWidth, newHeight).catch((err) => console.error("DB Error scaling down:", err));
    });

    return { scaleUpButton, scaleDownButton };
  },

  _renderGroup: function (screenshotRecord, konvaImage, scaleUpButton, scaleDownButton) {
    const { id, x, y } = screenshotRecord;

    const screenshotGroup = new Konva.Group({
      x: x,
      y: y,
      draggable: true,
      id: `screenshotGroup-${id}`,
      name: "screenshotGroup",
      width: konvaImage.width(),
      height: konvaImage.height(),
    });

    screenshotGroup.add(konvaImage);
    screenshotGroup.add(scaleUpButton);
    screenshotGroup.add(scaleDownButton);
    Stage.annotationLayer.add(screenshotGroup);

    screenshotGroup.on("dragend", () => {
      const newX = screenshotGroup.x();
      const newY = screenshotGroup.y();
      Screenshot.updatePosition(id, newX, newY).catch((err) => {
        console.error("Failed to update screenshot position in DB:", err);
      });
    });

    screenshotGroup.on("mouseenter", function () {
      if (!Stage.isEraserActive && Stage.konvaStage && Stage.konvaStage.container()) {
        Stage.konvaStage.container().style.cursor = "pointer";
        if (Stage.selectedScreenshotGroup !== this) {
          this.find(".scaleButton").forEach((btn) => btn.visible(true));
          Stage.annotationLayer.batchDraw();
        }
      }
    });

    screenshotGroup.on("mouseleave", function () {
      if (Stage.konvaStage && Stage.konvaStage.container()) {
        Stage.konvaStage.container().style.cursor = Stage.isEraserActive ? "default" : "crosshair";
        if (Stage.selectedScreenshotGroup !== this) {
          this.find(".scaleButton").forEach((btn) => btn.visible(false));
          Stage.annotationLayer.batchDraw();
        }
      }
    });

    screenshotGroup.on("mouseover", function () {
      if (Stage.isEraserActive) {
        const groupId = this.id();
        const screenshotIdToDelete = groupId.substring(groupId.indexOf("-") + 1);
        Screenshot.delete(screenshotIdToDelete)
          .then((success) => {
            if (success) {
              this.destroy();
              Stage.annotationLayer.batchDraw();
              if (Stage.selectedScreenshotGroup === this) {
                Stage.selectedScreenshotGroup = null;
                Stage.transformer.nodes([]);
              }
            } else {
              console.error("Eraser: Failed to delete screenshot from DB, Konva node not removed.");
            }
          })
          .catch((err) => {
            console.error("Eraser: Error during screenshot DB deletion:", err);
          });
      }
    });

    screenshotGroup.on("click tap", (e) => {
      if (Stage.isEraserActive) return;
      if (e.target.hasName("scaleButton") || e.target.getParent()?.hasName("scaleButton")) {
        return;
      }

      if (Stage.selectedScreenshotGroup && Stage.selectedScreenshotGroup !== screenshotGroup) {
        Stage.selectedScreenshotGroup.find(".scaleButton").forEach((btn) => btn.visible(false));
      }

      if (Stage.selectedScreenshotGroup === screenshotGroup && Stage.transformer.nodes()[0] === screenshotGroup) {
        return;
      }

      Stage.selectedScreenshotGroup = screenshotGroup;
      Stage.transformer.nodes([screenshotGroup]);
      screenshotGroup.find(".scaleButton").forEach((btn) => btn.visible(true));
      Stage.annotationLayer.batchDraw();
    });
  },

  save: async function (bookUniqueId, x, y, width, height, blob) {
    if (!DB.instance) {
      console.error("Screenshot.save: Database not initialized.");
      return null;
    }
    if (!bookUniqueId) {
      console.error("Screenshot.save: Missing bookUniqueId.");
      return null;
    }
    return new Promise((resolve, reject) => {
      const transaction = DB.instance.transaction(["screenshotStore"], "readwrite");
      const store = transaction.objectStore("screenshotStore");
      const screenshotId = crypto.randomUUID();

      const newScreenshotRecord = {
        id: screenshotId,
        bookUniqueId: bookUniqueId,
        x: x,
        y: y,
        width: width,
        height: height,
        blob: blob,
        createdAt: Date.now(),
      };

      const request = store.put(newScreenshotRecord);
      request.onsuccess = () => {
        console.log("Screenshot.save: Screenshot saved to DB with ID:", screenshotId);
        resolve(screenshotId);
      };
      request.onerror = (event) => {
        console.error("Screenshot.save: Error saving screenshot to DB:", event.target.error);
        reject(event.target.error);
      };
    });
  },

  delete: async function (id) {
    if (!DB.instance) {
      console.error("Screenshot.delete: Database not initialized.");
      return false;
    }
    return new Promise((resolve, reject) => {
      const transaction = DB.instance.transaction(["screenshotStore"], "readwrite");
      const store = transaction.objectStore("screenshotStore");
      const deleteRequest = store.delete(id);

      deleteRequest.onsuccess = () => resolve(true);
      deleteRequest.onerror = (event) => reject(event.target.error);
    });
  },

  updatePosition: async function (id, newX, newY) {
    if (!DB.instance) {
      console.error("Screenshot.updatePosition: Database not initialized.");
      return false;
    }
    return new Promise((resolve, reject) => {
      const transaction = DB.instance.transaction(["screenshotStore"], "readwrite");
      const store = transaction.objectStore("screenshotStore");
      const getRequest = store.get(id);

      getRequest.onsuccess = (event) => {
        const record = event.target.result;
        if (record) {
          record.x = newX;
          record.y = newY;
          const putRequest = store.put(record);
          putRequest.onsuccess = () => resolve(true);
          putRequest.onerror = (putEvent) => {
            console.error("Screenshot.updatePosition: Error putting updated record:", putEvent.target.error);
            reject(putEvent.target.error);
          };
        } else {
          console.warn("Screenshot.updatePosition: Record not found for ID:", id);
          resolve(false);
        }
      };
      getRequest.onerror = (event) => {
        console.error("Screenshot.updatePosition: Error getting record:", event.target.error);
        reject(event.target.error);
      };
    });
  },

  updateDimensions: async function (id, newWidth, newHeight) {
    if (!DB.instance) {
      console.error("Screenshot.updateDimensions: Database not initialized.");
      return false;
    }
    return new Promise((resolve, reject) => {
      const transaction = DB.instance.transaction(["screenshotStore"], "readwrite");
      const store = transaction.objectStore("screenshotStore");
      const getRequest = store.get(id);

      getRequest.onsuccess = (event) => {
        const record = event.target.result;
        if (record) {
          record.width = newWidth;
          record.height = newHeight;
          const putRequest = store.put(record);
          putRequest.onsuccess = () => resolve(true);
          putRequest.onerror = (putEvent) => {
            console.error("Screenshot.updateDimensions: Error putting updated record:", putEvent.target.error);
            reject(putEvent.target.error);
          };
        } else {
          console.warn("Screenshot.updateDimensions: Record not found for ID:", id);
          resolve(false);
        }
      };
      getRequest.onerror = (event) => {
        console.error("Screenshot.updateDimensions: Error getting record:", event.target.error);
        reject(event.target.error);
      };
    });
  },

  load: async function (bookUniqueId) {
    if (!DB.instance) {
      console.error("Screenshot.load: Database not initialized.");
      return [];
    }
    if (!bookUniqueId) {
      console.warn("Screenshot.load: Missing bookUniqueId.");
      return [];
    }

    return new Promise((resolve, reject) => {
      const transaction = DB.instance.transaction(["screenshotStore"], "readonly");
      const store = transaction.objectStore("screenshotStore");
      const index = store.index("bookUniqueId");
      const request = index.getAll(bookUniqueId);

      request.onsuccess = (event) => resolve(event.target.result || []);
      request.onerror = (event) => reject(event.target.error);
    });
  },
};

const Eraser = {
  toggle: function () {
    Stage.isEraserActive = !Stage.isEraserActive;
    if (Stage.isEraserActive) {
      UI.Toast.show("Eraser mode enabled.", "info", 850);

      Highlight.isActive = false;
      if (Highlight.currentGroup) Highlight.cancel(Stage.konvaStage, Stage.annotationLayer);

      Note.isEditing = false;
      if (UI.stickyNoteElement.style.display === "block") {
        UI.stickyNoteTextarea.blur();
      }

      if (Stage.konvaStage) {
        Stage.konvaStage.container().style.cursor = "default";
        Stage.konvaStage.on("mousedown.eraserMode touchstart.eraserMode", Helpers.preventClickPropagation);
      }
    } else {
      UI.Toast.show("Eraser mode disabled.", "info", 850);
      if (Stage.konvaStage) {
        Stage.konvaStage.container().style.cursor = "crosshair";
        Stage.konvaStage.off("mousedown.eraserMode touchstart.eraserMode");
      }
    }
  },
};

const Helpers = {
  getDistance: function (p1, p2) {
    return Math.sqrt(Math.pow(p2.x - p1.x, 2) + Math.pow(p2.y - p1.y, 2));
  },

  getCenter: function (p1, p2) {
    return {
      x: (p1.x + p2.x) / 2,
      y: (p1.y + p2.y) / 2,
    };
  },

  getUniqueIdFromUrl: function (hash) {
    if (hash && hash.startsWith(Book.VIEW_HASH_PREFIX)) {
      const id = hash.substring(Book.VIEW_HASH_PREFIX.length);
      if (id && id.length > 10) return id;
    }
    return null;
  },

  preventClickPropagation: function (e) {
    if (e && e.evt) {
      e.evt.preventDefault();
      e.evt.stopPropagation();
    }
  },

  getRelativePointerPosition: function (stageInstance, pointerPosition = null) {
    const pointer = pointerPosition || (stageInstance ? stageInstance.getPointerPosition() : null);
    if (!stageInstance || !pointer) return null;
    const transform = stageInstance.getAbsoluteTransform().copy();
    transform.invert();
    return transform.point(pointer);
  },

  handleAppPaste: async function (event) {
    if (Route.currentView !== "pdf" || Note.isEditing || !Route.currentBookUniqueId) {
      if (!Route.currentBookUniqueId) console.warn("Paste ignored: No current book loaded.");
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    const pasteViewportPos = Stage.konvaStage ? Stage.konvaStage.getPointerPosition() : null;
    let pasteStagePos = Stage.konvaStage ? Helpers.getRelativePointerPosition(Stage.konvaStage) : null;

    if (!pasteStagePos && pasteViewportPos && Stage.konvaStage) {
      const transform = Stage.konvaStage.getAbsoluteTransform().copy().invert();
      pasteStagePos = transform.point(pasteViewportPos);
    }

    if (!pasteStagePos) {
      UI.Toast.show("Could not determine where to paste. Ensure cursor is over document.", "warning");
      return;
    }

    try {
      const clipboardItems = await navigator.clipboard.read();
      for (const item of clipboardItems) {
        const imageType = item.types.find((type) => type.startsWith("image/"));
        if (imageType) {
          const blob = await item.getType(imageType);
          const tempUrl = URL.createObjectURL(blob);
          const tempImg = new Image();
          tempImg.onload = async () => {
            const width = tempImg.naturalWidth / 3;
            const height = tempImg.naturalHeight / 3;
            URL.revokeObjectURL(tempUrl);

            if (width > 0 && height > 0) {
              try {
                const newScreenshotId = await Screenshot.save(Route.currentBookUniqueId, pasteStagePos.x, pasteStagePos.y, width, height, blob);
                if (newScreenshotId) {
                  const screenshotRecord = {
                    id: newScreenshotId,
                    bookUniqueId: Route.currentBookUniqueId,
                    x: pasteStagePos.x,
                    y: pasteStagePos.y,
                    width: width,
                    height: height,
                    blob: blob,
                  };
                  Screenshot.render(screenshotRecord);
                  Book.hasAnnotatedInSession = true;
                } else {
                  throw new Error("Failed to save screenshot to DB, received null ID.");
                }
              } catch (saveRenderError) {
                console.error("Error during screenshot save/render:", saveRenderError);
                UI.Toast.show("Failed to save or display pasted screenshot.", "error");
              }
            } else {
              UI.Toast.show("Pasted image seems to be empty or invalid.", "warning");
            }
          };
          tempImg.onerror = () => {
            URL.revokeObjectURL(tempUrl);
            UI.Toast.show("Could not process the pasted image data.", "error");
          };
          tempImg.src = tempUrl;
          break;
        }
      }
    } catch (err) {
      console.error("Failed to read clipboard contents: ", err);
      if (err.name === "NotAllowedError") {
        UI.Toast.show("Clipboard permission denied. Please allow clipboard access.", "warning");
      } else if (err.name === "NotFoundError") {
        UI.Toast.show("No image found on the clipboard to paste.", "info");
      } else {
        UI.Toast.show("Could not read clipboard. See console for details.", "error");
        console.error("Helpers.handleAppPaste: Clipboard error:", err);
      }
    }
  },
};

document.addEventListener("DOMContentLoaded", async () => {
  UI.Toast.show("Starting readmap..", "", 1000);
  window.addEventListener("hashchange", async () => await Route.handleChange());
  try {
    await DB.open();
    await Shelf.Cover.loadTitles();
    await Route.handleChange();
    if (!Stage.new()) return Folder.error();
    UI.init();
    Folder.init();
    await Shelf.updateSort(null, false);
  } catch (error) {
    Folder.error();
    UI.Toast.show("Error loading..", "error");
  }
});
