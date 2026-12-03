const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches
const header = document.querySelector(".site-header")
const progress = document.querySelector(".scroll-progress")
const menuButton = document.querySelector(".menu-button")
const nav = document.querySelector(".site-nav")

function updateScrollUI() {
    const y = window.scrollY
    header?.classList.toggle("is-scrolled", y > 24)

    if (progress) {
        const available = document.documentElement.scrollHeight - window.innerHeight
        progress.style.width = `${available > 0 ? (y / available) * 100 : 0}%`
    }
}

updateScrollUI()
window.addEventListener("scroll", updateScrollUI, { passive: true })

function closeMenu() {
    document.body.classList.remove("menu-open")
    menuButton?.setAttribute("aria-expanded", "false")
}

menuButton?.addEventListener("click", () => {
    const open = document.body.classList.toggle("menu-open")
    menuButton.setAttribute("aria-expanded", String(open))
})

nav?.querySelectorAll("a").forEach((link) => link.addEventListener("click", closeMenu))

document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeMenu()
})

const revealItems = document.querySelectorAll("[data-reveal]")

if (prefersReducedMotion || !("IntersectionObserver" in window)) {
    revealItems.forEach((item) => item.classList.add("is-visible"))
} else {
    const revealObserver = new IntersectionObserver(
        (entries, observer) => {
            entries.forEach((entry) => {
                if (!entry.isIntersecting) return
                entry.target.classList.add("is-visible")
                observer.unobserve(entry.target)
            })
        },
        { rootMargin: "0px 0px -8%", threshold: 0.08 }
    )

    revealItems.forEach((item) => revealObserver.observe(item))
}

const parallaxImage = document.querySelector("[data-parallax]")

if (parallaxImage && !prefersReducedMotion) {
    let scheduled = false

    const updateParallax = () => {
        const container = parallaxImage.parentElement
        const bounds = container.getBoundingClientRect()
        const visible = Math.max(0, Math.min(window.innerHeight, window.innerHeight - bounds.top))
        const progressValue = visible / (window.innerHeight + bounds.height)
        const offset = -8 + progressValue * 13
        parallaxImage.style.setProperty("--parallax-y", `${offset}%`)
        scheduled = false
    }

    window.addEventListener(
        "scroll",
        () => {
            if (scheduled) return
            scheduled = true
            requestAnimationFrame(updateParallax)
        },
        { passive: true }
    )

    updateParallax()
}

const cursor = document.querySelector(".site-cursor")
const cursorLabel = cursor?.querySelector("span")
const canUseCursor = cursor && window.matchMedia("(hover: hover) and (pointer: fine)").matches

if (canUseCursor) {
    let pointerX = -100
    let pointerY = -100
    let currentX = -100
    let currentY = -100
    let scale = 0.15
    let targetScale = 0.15

    window.addEventListener("pointermove", (event) => {
        pointerX = event.clientX
        pointerY = event.clientY
        cursor.classList.add("is-visible")
    })

    document.querySelectorAll("[data-cursor]").forEach((target) => {
        target.addEventListener("pointerenter", () => {
            if (cursorLabel) cursorLabel.textContent = target.dataset.cursor || "View"
            targetScale = 1
        })
        target.addEventListener("pointerleave", () => {
            targetScale = 0.15
        })
    })

    const renderCursor = () => {
        currentX += (pointerX - currentX) * 0.18
        currentY += (pointerY - currentY) * 0.18
        scale += (targetScale - scale) * 0.18
        cursor.style.transform = `translate3d(${currentX - 44}px, ${currentY - 44}px, 0) scale(${scale})`
        requestAnimationFrame(renderCursor)
    }

    renderCursor()
}

document.querySelectorAll(".project-card[data-tilt]").forEach((card) => {
    if (prefersReducedMotion || !window.matchMedia("(hover: hover)").matches) return

    card.addEventListener("pointermove", (event) => {
        const bounds = card.getBoundingClientRect()
        const x = (event.clientX - bounds.left) / bounds.width - 0.5
        const y = (event.clientY - bounds.top) / bounds.height - 0.5
        card.style.transform = `perspective(1000px) rotateX(${-y * 2.4}deg) rotateY(${x * 2.4}deg)`
    })

    card.addEventListener("pointerleave", () => {
        card.style.transform = "perspective(1000px) rotateX(0) rotateY(0)"
    })
})

const lightbox = document.querySelector(".lightbox")
const lightboxImage = lightbox?.querySelector("img")

document.querySelectorAll("[data-lightbox]").forEach((figure) => {
    figure.setAttribute("tabindex", "0")
    figure.setAttribute("role", "button")
    figure.setAttribute("aria-label", "Open image at full size")

    const open = () => {
        const image = figure.querySelector("img")
        if (!lightbox || !lightboxImage || !image) return
        lightboxImage.src = image.currentSrc || image.src
        lightboxImage.alt = image.alt
        lightbox.showModal()
    }

    figure.addEventListener("click", open)
    figure.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
            event.preventDefault()
            open()
        }
    })
})

lightbox?.querySelector(".lightbox-close")?.addEventListener("click", () => lightbox.close())
lightbox?.addEventListener("click", (event) => {
    if (event.target === lightbox) lightbox.close()
})

if (!prefersReducedMotion) {
    document.querySelectorAll("a[href]").forEach((link) => {
        const href = link.getAttribute("href")
        if (!href || href.startsWith("#") || link.target === "_blank" || link.hasAttribute("download")) return

        const target = new URL(link.href, window.location.href)
        if (target.origin !== window.location.origin) return

        link.addEventListener("click", (event) => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
            event.preventDefault()
            document.body.classList.add("page-leaving")
            window.setTimeout(() => {
                window.location.href = target.href
            }, 430)
        })
    })
}

document.querySelectorAll("[data-year]").forEach((element) => {
    element.textContent = String(new Date().getFullYear())
})
