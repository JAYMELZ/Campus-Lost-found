"use strict";

/* =====================================================================
   CAMPUSFIND - CAMPUS LOST & FOUND MANAGEMENT SYSTEM
   Object-Oriented design integrating the four pillars of OOP:

   ENCAPSULATION  - private fields (#) + getters; state only changes
                    through validated methods (e.g. Item.approveClaim()).
   INHERITANCE    - Entity -> User -> Student / Admin
                    Entity -> Item -> LostItem / FoundItem
                    Repository -> UserRepository / ItemRepository
   POLYMORPHISM   - Student/Admin override role, navigation, permissions;
                    LostItem/FoundItem override claim behaviour.
                    The UI calls the same methods on any User or Item.
   ABSTRACTION    - Entity, User, Item and Repository are abstract
                    (cannot be instantiated); services hide storage and
                    business rules from the UI.
   ===================================================================== */


/* =====================================================================
   DOMAIN MODEL
   ===================================================================== */

/** ABSTRACT base class for everything that has an id. */
class Entity {
  #id;

  constructor(id) {
    if (new.target === Entity) {
      throw new TypeError("Entity is abstract and cannot be instantiated.");
    }
    this.#id = id ?? Date.now() + Math.floor(Math.random() * 1000);
  }

  get id() { return this.#id; }

  toJSON() { return { id: this.#id }; }
}


/* ---------------------------- USERS ---------------------------------- */

/** ABSTRACT user. Subclasses define role, navigation and permissions. */
class User extends Entity {
  #name;
  #email;
  #password;

  constructor({ id, name, email, password }) {
    if (new.target === User) {
      throw new TypeError("User is abstract. Use Student or Admin.");
    }
    super(id);
    this.#name = name;
    this.#email = email.toLowerCase();
    this.#password = password;
  }

  get name() { return this.#name; }
  get email() { return this.#email; }

  /** The password is never exposed; it can only be checked. */
  checkPassword(attempt) { return this.#password === attempt; }

  // ---- abstract members (must be overridden) ----
  get role() { throw new Error("role must be implemented by a subclass."); }
  getNavigation() { throw new Error("getNavigation() must be implemented."); }
  getWelcome() { throw new Error("getWelcome() must be implemented."); }
  get canReportItems() { return false; }
  get canDeleteItems() { return false; }
  get canManageClaims() { return false; }
  canRequestClaim(item) { return false; }

  canAccess(page) {
    return this.getNavigation().some(entry => entry.page === page);
  }

  toJSON() {
    return {
      ...super.toJSON(),
      name: this.#name,
      email: this.#email,
      password: this.#password,
      role: this.role
    };
  }
}

class Student extends User {
  #studentId;

  constructor(data) {
    super(data);
    this.#studentId = data.studentId;
  }

  get studentId() { return this.#studentId; }
  get role() { return "Student"; }
  get canReportItems() { return true; }

  canRequestClaim(item) {
    return item.isClaimable && item.ownerEmail !== this.email;
  }

  getNavigation() {
    return [
      { page: "dashboard", label: "🏠 Dashboard" },
      { page: "report",    label: "＋ Report Item" },
      { page: "items",     label: "📦 Browse Items" },
      { page: "myReports", label: "📝 My Reports" }
    ];
  }

  getWelcome() {
    return {
      title: "Welcome," + this.name + "!",
      text: "Report lost belongings and help return found items to their rightful owners."
    };
  }

  toJSON() { 
    return { ...super.toJSON(), studentId: this.#studentId }; 
}
}

class Admin extends User {
  get role() { return "Admin"; }
  get canDeleteItems() { return true; }
  get canManageClaims() { return true; }

  getNavigation() {
    return [
      { page: "dashboard", label: "🏠 Dashboard" },
      { page: "items",     label: "📦 All Items" },
      { page: "claims",    label: "📋 Claim Requests" },
      { page: "users",     label: "👥 Students" }
    ];
  }

  getWelcome() {
    return {
      title: "Welcome, Administrator!",
      text: "Manage campus reports, review claims, and monitor registered students."
    };
  }
}

/** FACTORY: builds the right User subclass from stored data. */
class UserFactory {
  static create(data) {
    return data.role === "Admin" ? new Admin(data) : new Student(data);
  }
}


/* ---------------------------- ITEMS ---------------------------------- */

/** ABSTRACT report of a lost or found item. */
class Item extends Entity {
  static STATUS = Object.freeze({
    AVAILABLE: "Available",
    PENDING: "Pending Approval",
    CLAIMED: "Claimed"
  });

  #name;
  #category;
  #location;
  #description;
  #reporter;
  #ownerEmail;
  #date;
  #photo;
  #status;
  #claimBy;
  #claimedBy;

  constructor(data) {
    if (new.target === Item) {
      throw new TypeError("Item is abstract. Use LostItem or FoundItem.");
    }
    super(data.id);
    this.#name = data.name;
    this.#category = data.category;
    this.#location = data.location;
    this.#description = data.description;
    this.#reporter = data.reporter;
    this.#ownerEmail = data.ownerEmail;
    this.#date = data.date || new Date().toLocaleDateString();
    this.#photo = data.photo || "";
    this.#status = data.status || Item.STATUS.AVAILABLE;
    this.#claimBy = data.claimBy || "";
    this.#claimedBy = data.claimedBy || "";
  }
  

  get name() { return this.#name; }
  get category() { return this.#category; }
  get location() { return this.#location; }
  get description() { return this.#description; }
  get reporter() { return this.#reporter; }
  get ownerEmail() { return this.#ownerEmail; }
  get date() { return this.#date; }
  get photo() { return this.#photo; }
  get status() { return this.#status; }
  get claimBy() { return this.#claimBy; }
  get claimedBy() { return this.#claimedBy; }
  get isClaimed() { return this.#status === Item.STATUS.CLAIMED; }
  get isPending() { return this.#status === Item.STATUS.PENDING; }

  // ---- abstract / polymorphic members ----
  get type() { throw new Error("type must be implemented by a subclass."); }
  get isClaimable() { return false; }
  requestClaim(email) { throw new Error("requestClaim() must be implemented."); }

  /** Protected helper (by convention) used by subclasses. */
  _markPending(email) {
    this.#status = Item.STATUS.PENDING;
    this.#claimBy = email;
  }

  approveClaim() {
    if (!this.isPending) throw new Error("There is no pending claim to approve.");
    this.#status = Item.STATUS.CLAIMED;
    this.#claimedBy = this.#claimBy;
    this.#claimBy = "";
  }

  rejectClaim() {
    if (!this.isPending) throw new Error("There is no pending claim to reject.");
    this.#status = Item.STATUS.AVAILABLE;
    this.#claimBy = "";
  }

  toJSON() {
    return {
      ...super.toJSON(),
      type: this.type,
      name: this.#name,
      category: this.#category,
      location: this.#location,
      description: this.#description,
      reporter: this.#reporter,
      ownerEmail: this.#ownerEmail,
      date: this.#date,
      photo: this.#photo,
      status: this.#status,
      claimBy: this.#claimBy,
      claimedBy: this.#claimedBy
    };
  }
}

class LostItem extends Item {
  get type() { return "Lost"; }
  // A lost-item report cannot be "claimed" - it is the owner looking for it.
  get isClaimable() { return false; }
  requestClaim() {
    throw new Error("Lost item reports cannot be claimed.");
  }
}

class FoundItem extends Item {
  get type() { return "Found"; }
  get isClaimable() { return this.status === Item.STATUS.AVAILABLE; }
  requestClaim(email) {
    if (!this.isClaimable) {
      throw new Error("This item is no longer available for claiming.");
    }
    this._markPending(email);
  }
}

/** FACTORY: builds the right Item subclass from stored data. */
class ItemFactory {
  static create(data) {
    return data.type === "Found" ? new FoundItem(data) : new LostItem(data);
  }
}


/* =====================================================================
   DATA ACCESS (ABSTRACTION over localStorage)
   ===================================================================== */

/** ABSTRACT repository. Subclasses decide how to rebuild objects. */
class Repository {
  #key;

  constructor(key) {
    if (new.target === Repository) {
      throw new TypeError("Repository is abstract.");
    }
    this.#key = key;
  }

  hydrate(data) { throw new Error("hydrate() must be implemented."); }

  getAll() {
    let raw = [];
    try {
      raw = JSON.parse(localStorage.getItem(this.#key)) || [];
    } catch {
      raw = [];
    }
    return raw.map(entry => this.hydrate(entry));
  }

  saveAll(entities) {
    try {
      localStorage.setItem(this.#key, JSON.stringify(entities));
    } catch {
      throw new Error("Browser storage is full. Try a smaller photo.");
    }
  }
}

class UserRepository extends Repository {
  constructor() { super("campusUsers"); }
  hydrate(data) { return UserFactory.create(data); }
}

class ItemRepository extends Repository {
  constructor() { super("campusItems"); }
  hydrate(data) { return ItemFactory.create(data); }
}


/* =====================================================================
   SERVICES (business rules)
   ===================================================================== */

class AuthService {
  static SESSION_KEY = "campusSession";

  #users;

  constructor(userRepository) {
    this.#users = userRepository;
    this.#seedAdmin();
  }

  #seedAdmin() {
    const all = this.#users.getAll();
    if (!all.some(u => u.email === "admin@campus.com")) {
      all.push(new Admin({
        name: "System Administrator",
        email: "admin@campus.com",
        password: "admin123"
      }));
      this.#users.saveAll(all);
    }
  }

  getStudents() {
    return this.#users.getAll().filter(u => u instanceof Student);
  }

  findByEmail(email) {
    return this.#users.getAll().find(u => u.email === email.toLowerCase());
  }

  register({ name, studentId, email, password }) {
    name = name.trim();
    studentId = studentId.trim();
    email = email.trim().toLowerCase();

    if (!name || !studentId || !email || !password) {
      throw new Error("Please complete all fields.");
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error("Please enter a valid email address.");
    }
    if (password.length < 6) {
      throw new Error("Password must be at least 6 characters.");
    }

    const all = this.#users.getAll();
    const taken = all.some(u =>
      u.email === email ||
      (u instanceof Student &&
        u.studentId.toLowerCase() === studentId.toLowerCase())
    );
    if (taken) throw new Error("Email or Student ID is already registered.");

    all.push(new Student({ name, studentId, email, password }));
    this.#users.saveAll(all);
  }

  login(email, password, role) {
    const user = this.findByEmail(email.trim());
    if (!user || !user.checkPassword(password) || user.role !== role) {
      throw new Error("Invalid email, password, or account type.");
    }
    sessionStorage.setItem(
      AuthService.SESSION_KEY,
      JSON.stringify({ email: user.email, role: user.role })
    );
    return user;
  }

  restoreSession() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(AuthService.SESSION_KEY));
      if (!saved) return null;
      const user = this.findByEmail(saved.email);
      return user && user.role === saved.role ? user : null;
    } catch {
      return null;
    }
  }

  logout() {
    sessionStorage.removeItem(AuthService.SESSION_KEY);
  }
}

class ItemService {
  #repo;

  constructor(itemRepository) { this.#repo = itemRepository; }

  getAll() { return this.#repo.getAll(); }

  search(term) {
    const q = term.trim().toLowerCase();
    return this.getAll().filter(i =>
      i.name.toLowerCase().includes(q) ||
      i.category.toLowerCase().includes(q) ||
      i.location.toLowerCase().includes(q)
    );
  }

  getByOwner(email) { return this.getAll().filter(i => i.ownerEmail === email); }
  getPending() { return this.getAll().filter(i => i.isPending); }

  getStats() {
    const all = this.getAll();
    return {
      total: all.length,
      lost: all.filter(i => i.type === "Lost" && !i.isClaimed).length,
      found: all.filter(i => i.type === "Found" && !i.isClaimed).length,
      claimed: all.filter(i => i.isClaimed).length
    };
  }

  create(data, reporter) {
    const name = data.name.trim();
    const location = data.location.trim();
    const description = data.description.trim();

    if (!name || !data.category || !location || !description) {
      throw new Error("Please complete all fields.");
    }

    const item = ItemFactory.create({
      ...data,
      name, location, description,
      reporter: reporter.name,
      ownerEmail: reporter.email,
      photo: data.photo || ""
    });

    const all = this.getAll();
    all.push(item);
    this.#repo.saveAll(all);
    return item;
  }

  #mutate(id, action) {
    const all = this.getAll();
    const item = all.find(i => i.id === id);
    if (!item) throw new Error("Item not found.");
    action(item);
    this.#repo.saveAll(all);
  }

  requestClaim(id, claimant) { this.#mutate(id, i => i.requestClaim(claimant.email)); }
  approveClaim(id) { this.#mutate(id, i => i.approveClaim()); }
  rejectClaim(id) { this.#mutate(id, i => i.rejectClaim()); }

  delete(id) {
    this.#repo.saveAll(this.getAll().filter(i => i.id !== id));
  }
}

/** Reads, validates and compresses a photo so it fits in localStorage. */
class ImageService {
  static MAX_FILE_BYTES = 8 * 1024 * 1024;
  static MAX_DIMENSION = 800;
  static QUALITY = 0.75;

  static async toDataUrl(file) {
    if (!file.type.startsWith("image/")) {
      throw new Error("Please choose an image file.");
    }
    if (file.size > ImageService.MAX_FILE_BYTES) {
      throw new Error("The image is too large (maximum 8 MB).");
    }

    const source = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error("Could not read the image."));
      reader.readAsDataURL(file);
    });

    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("That file is not a valid image."));
      image.src = source;
    });

    const scale = Math.min(1, ImageService.MAX_DIMENSION / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", ImageService.QUALITY);
  }
}


/* =====================================================================
   USER INTERFACE CONTROLLER
   ===================================================================== */

const $ = id => document.getElementById(id);

class App {
  static TITLES = Object.freeze({
    dashboard: "Dashboard",
    report: "Report an Item",
    items: "Browse Items",
    myReports: "My Reports",
    claims: "Claim Requests",
    users: "Registered Students"
  });

  #auth;
  #items;
  #user = null;
  #photoData = "";
  #photoTask = Promise.resolve();

  constructor(authService, itemService) {
    this.#auth = authService;
    this.#items = itemService;
  }

  start() {
    this.#bindAuth();
    this.#bindPasswordToggles();
    this.#bindReportForm();
    $("search").addEventListener("input", () => this.#renderItems());
    $("logoutBtn").addEventListener("click", () => this.#logout());

    const restored = this.#auth.restoreSession();
    if (restored) this.#openSystem(restored);
  }

  /* ----------------------------- AUTH UI ----------------------------- */

  #bindAuth() {
    $("loginBtn").addEventListener("click", () => this.#login());
    $("registerBtn").addEventListener("click", () => this.#register());

    $("showRegisterLink").addEventListener("click", e => {
      e.preventDefault();
      this.#showAuthForm("register");
    });
    $("showLoginLink").addEventListener("click", e => {
      e.preventDefault();
      this.#showAuthForm("login");
    });

    $("loginForm").addEventListener("keydown", e => {
      if (e.key === "Enter") this.#login();
    });
    $("registerForm").addEventListener("keydown", e => {
      if (e.key === "Enter") this.#register();
    });
  }

  /** Eye icon: toggles a password field between hidden and visible. */
  #bindPasswordToggles() {
    document.querySelectorAll(".toggle-password").forEach(button => {
      button.addEventListener("click", () => {
        const input = button.parentElement.querySelector("input");
        const show = input.type === "password";
        input.type = show ? "text" : "password";
        button.classList.toggle("visible", show);
        button.setAttribute("aria-pressed", String(show));
        button.setAttribute("aria-label", show ? "Hide password" : "Show password");
      });
    });
  }

  #resetPasswordToggles() {
    document.querySelectorAll(".password-field").forEach(field => {
      field.querySelector("input").type = "password";
      const button = field.querySelector(".toggle-password");
      button.classList.remove("visible");
      button.setAttribute("aria-pressed", "false");
      button.setAttribute("aria-label", "Show password");
    });
  }

  #showAuthForm(which) {
    $("loginForm").classList.toggle("hidden", which !== "login");
    $("registerForm").classList.toggle("hidden", which !== "register");
    this.#resetPasswordToggles();
  }

  #login() {
    try {
      const user = this.#auth.login(
        $("loginEmail").value,
        $("loginPassword").value,
        $("loginRole").value
      );
      this.#openSystem(user);
    } catch (error) {
      alert(error.message);
    }
  }

  #register() {
    try {
      this.#auth.register({
        name: $("regName").value,
        studentId: $("regStudentId").value,
        email: $("regEmail").value,
        password: $("regPassword").value
      });
      alert("Registration successful! You can now login.");
      ["regName", "regStudentId", "regEmail", "regPassword"]
        .forEach(id => { $(id).value = ""; });
      this.#showAuthForm("login");
    } catch (error) {
      alert(error.message);
    }
  }

  #logout() {
    if (!confirm("Are you sure you want to logout?")) return;
    this.#auth.logout();
    this.#user = null;

    $("app").classList.add("hidden");
    $("authPage").classList.remove("hidden");
    $("loginEmail").value = "";
    $("loginPassword").value = "";
    this.#showAuthForm("login");
  }

  /* --------------------------- MAIN SYSTEM --------------------------- */

  #openSystem(user) {
    this.#user = user;

    $("authPage").classList.add("hidden");
    $("app").classList.remove("hidden");
    $("userName").textContent = user.name;
    $("userRole").textContent = user.role;

    // Polymorphism: each user type supplies its own menu and welcome text.
    const welcome = user.getWelcome();
    $("welcomeTitle").textContent = welcome.title;
    $("welcomeText").textContent = welcome.text;

    const nav = $("navigation");
    nav.innerHTML = "";
    user.getNavigation().forEach(({ page, label }) => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.page = page;
      button.textContent = label;
      button.addEventListener("click", () => this.#showPage(page));
      nav.appendChild(button);
    });

    this.#showPage("dashboard");
  }

  #showPage(page) {
    if (!this.#user || !this.#user.canAccess(page)) return;

    document.querySelectorAll(".page").forEach(s => s.classList.add("hidden"));
    $(page).classList.remove("hidden");

    document.querySelectorAll("#navigation button").forEach(button => {
      button.classList.toggle("active", button.dataset.page === page);
    });

    $("pageTitle").textContent = App.TITLES[page];
    this.#refresh();
  }

  #refresh() {
    this.#renderStats();
    this.#renderItems();
    this.#renderMyReports();
    this.#renderClaims();
    this.#renderUsers();
  }

  /* --------------------------- REPORT FORM --------------------------- */

  #bindReportForm() {
    $("type").addEventListener("change", () => this.#syncPhotoField());
    $("photo").addEventListener("change", e => this.#onPhotoSelected(e));
    $("removePhotoBtn").addEventListener("click", () => this.#clearPhoto());
    $("itemForm").addEventListener("submit", e => this.#submitReport(e));
  }

  /** Show photo upload for BOTH Lost and Found items. */
#syncPhotoField() {
    $("photoGroup").classList.remove("hidden");
}

  #onPhotoSelected(event) {
    const file = event.target.files[0];
    if (!file) {
      this.#clearPhoto();
      return;
    }

    this.#photoTask = ImageService.toDataUrl(file)
      .then(dataUrl => {
        this.#photoData = dataUrl;
        $("photoPreviewImg").src = dataUrl;
        $("photoPreview").classList.remove("hidden");
      })
      .catch(error => {
        alert(error.message);
        this.#clearPhoto();
      });
  }

  #clearPhoto() {
    this.#photoData = "";
    $("photo").value = "";
    $("photoPreviewImg").removeAttribute("src");
    $("photoPreview").classList.add("hidden");
  }

  async #submitReport(event) {
    event.preventDefault();
    if (!this.#user || !this.#user.canReportItems) return;

    await this.#photoTask; // make sure the photo has finished processing

    try {
      this.#items.create({
        name: $("itemName").value,
        category: $("category").value,
        type: $("type").value,
        location: $("location").value,
        description: $("description").value,
        photo: this.#photoData
      }, this.#user);

      $("itemForm").reset();
      this.#clearPhoto();
      this.#syncPhotoField();
      alert("Your item report was submitted successfully!");
      this.#showPage("myReports");
    } catch (error) {
      alert(error.message);
    }
  }

  /* ----------------------------- RENDERING --------------------------- */

  #renderStats() {
    const stats = this.#items.getStats();
    $("total").textContent = stats.total;
    $("lost").textContent = stats.lost;
    $("found").textContent = stats.found;
    $("claimed").textContent = stats.claimed;
  }

  #renderList(container, items, emptyMessage, decorate) {
    container.innerHTML = "";
    if (items.length === 0) {
      const empty = document.createElement("p");
      empty.className = "empty";
      empty.textContent = emptyMessage;
      container.appendChild(empty);
      return;
    }
    items.forEach(item => {
      const card = this.#createItemCard(item);
      if (decorate) decorate(card, item);
      container.appendChild(card);
    });
  }

  #renderItems() {
    this.#renderList(
      $("itemList"),
      this.#items.search($("search").value),
      "No items found."
    );
  }

  #renderMyReports() {
    if (!this.#user || !(this.#user instanceof Student)) return;
    this.#renderList(
      $("myReportList"),
      this.#items.getByOwner(this.#user.email),
      "You have no reports yet."
    );
  }

  #renderClaims() {
    if (!this.#user || !this.#user.canManageClaims) return;

    this.#renderList(
      $("claimList"),
      this.#items.getPending(),
      "No pending claim requests.",
      (card, item) => {
        const claimant = this.#auth.findByEmail(item.claimBy);
        const applicant = document.createElement("p");
        applicant.textContent =
          "Claim requested by: " + (claimant ? claimant.name : item.claimBy);

        const actions = document.createElement("div");
        actions.className = "actions";
        actions.append(
          this.#button("Approve Claim", "approve", () => this.#decideClaim(item.id, true)),
          this.#button("Reject Claim", "delete", () => this.#decideClaim(item.id, false))
        );
        card.append(applicant, actions);
      }
    );
  }

  #renderUsers() {
    if (!this.#user || !this.#user.canManageClaims) return;

    const list = $("userList");
    list.innerHTML = "";
    const students = this.#auth.getStudents();

    if (students.length === 0) {
      list.innerHTML = '<p class="empty">No registered students yet.</p>';
      return;
    }

    const items = this.#items.getAll();
    students.forEach(student => {
      const card = document.createElement("div");
      card.className = "item-card";

      const name = document.createElement("h3");
      name.textContent = student.name;

      const lines = [
        "Student ID: " + student.studentId,
        "Email: " + student.email,
        "Reports: " + items.filter(i => i.ownerEmail === student.email).length
      ].map(text => {
        const p = document.createElement("p");
        p.textContent = text;
        return p;
      });

      card.append(name, ...lines);
      list.appendChild(card);
    });
  }

  #button(label, className, handler) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.textContent = label;
    button.addEventListener("click", handler);
    return button;
  }

  #createItemCard(item) {
    const card = document.createElement("div");
    card.className = "item-card";

    if (item.photo) {
      const photo = document.createElement("img");
      photo.className = "item-photo";
      photo.src = item.photo;
      photo.alt = "Photo of " + item.name;
      photo.loading = "lazy";
      card.appendChild(photo);
    }

    const title = document.createElement("h3");
    title.textContent = item.name;
    card.appendChild(title);

    [
      ["Type", item.type],
      ["Category", item.category],
      ["Location", item.location],
      ["Description", item.description],
      ["Reported by", item.reporter],
      ["Date", item.date],
      ["Status", item.status]
    ].forEach(([label, value]) => {
      const p = document.createElement("p");
      p.textContent = label + ": " + value;
      if (label === "Status") {
        p.className = "status status-" + item.status.toLowerCase().split(" ")[0];
      }
      card.appendChild(p);
    });

    const actions = document.createElement("div");
    actions.className = "actions";

    // Polymorphism: permissions come from the user, claimability from the item.
    if (this.#user.canRequestClaim(item)) {
      actions.appendChild(
        this.#button("Request Claim", "claim", () => this.#requestClaim(item.id))
      );
    }
    if (this.#user.canDeleteItems) {
      actions.appendChild(
        this.#button("Delete", "delete", () => this.#deleteItem(item.id))
      );
    }

    card.appendChild(actions);
    return card;
  }

  /* ------------------------------ ACTIONS ---------------------------- */

  #requestClaim(id) {
    if (!confirm("Send a claim request to the administrator?")) return;
    try {
      this.#items.requestClaim(id, this.#user);
      alert("Claim request sent! Please wait for admin approval.");
    } catch (error) {
      alert(error.message);
    }
    this.#refresh();
  }

  #decideClaim(id, approve) {
    const question = approve ? "Approve this claim request?" : "Reject this claim request?";
    if (!confirm(question)) return;
    try {
      if (approve) this.#items.approveClaim(id);
      else this.#items.rejectClaim(id);
      alert(approve ? "Claim approved successfully!" : "Claim request rejected.");
    } catch (error) {
      alert(error.message);
    }
    this.#refresh();
  }

  #deleteItem(id) {
    if (!this.#user.canDeleteItems) return;
    if (!confirm("Are you sure you want to delete this item?")) return;
    this.#items.delete(id);
    this.#refresh();
  }
}


/* =====================================================================
   START THE SYSTEM
   ===================================================================== */

const app = new App(
  new AuthService(new UserRepository()),
  new ItemService(new ItemRepository())
);
app.start();
