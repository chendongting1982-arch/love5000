(function () {
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    function onReady(callback) {
        if (document.readyState !== "loading") {
            callback();
        } else {
            document.addEventListener("DOMContentLoaded", callback);
        }
    }

    onReady(function () {
        if (reduce || typeof window.gsap === "undefined") {
            return;
        }

        var gsap = window.gsap;
        var head = document.querySelector(".page-head");
        if (head) {
            gsap.from(head.children, { y: 18, opacity: 0, stagger: 0.08, duration: 0.6, ease: "power2.out" });
        }

        var toolbar = document.querySelector(".toolbar-panel");
        if (toolbar) {
            gsap.from(toolbar, { y: 20, opacity: 0, duration: 0.7, ease: "power2.out", delay: 0.12 });
        }
    });
})();
